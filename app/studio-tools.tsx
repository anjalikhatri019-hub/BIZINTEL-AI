"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Combine, Save, Trash2 } from "lucide-react";
import { type Sheet, type Config, parseDay } from "../lib/analytics";
import { applyRecipe, checkedRecipes, combineSheets, compareChanges, displayCell, inspectValues, readiness, type Recipe } from "../lib/studio";
import { Dialog, Selector } from "./panels";

export function ChangePreview({ changes }: { changes: ReturnType<typeof compareChanges> }) {
  return <section className="studio-diff" aria-label="Before and after comparison"><h3>Before and after</h3><p className="sub">{changes.cells.toLocaleString()} changed cells · {changes.removed.toLocaleString()} removed records · {changes.total.toLocaleString()} total changes, including names and formats.</p>{!changes.total ? <p>No changes are needed.</p> : <><p className="sub">Original row numbers are preserved below. Showing {changes.items.length} of {changes.total.toLocaleString()} changes.</p><div className="gridtable"><table><thead><tr><th>Original row</th><th>Column</th><th>Before</th><th>After</th></tr></thead><tbody>{changes.items.map((item, i) => <tr key={i}><td>{item.row}</td><td>{item.column}</td><td className="studio-before"><span className="studio-raw">{item.before}</span></td><td className="studio-after"><span className="studio-raw">{item.after}</span></td></tr>)}</tbody></table></div></>}</section>;
}

export function useRecipes(owner: string | null) {
  const [state, setState] = useState<{ owner: string | null; recipes: Recipe[] }>({ owner: null, recipes: [] });
  const [message, setMessage] = useState("");
  const key = "bizintel-studio-steps-v1:" + (owner || "");
  useEffect(() => {
    setMessage("");
    if (!owner) { setState({ owner: null, recipes: [] }); return; }
    try { setState({ owner, recipes: checkedRecipes(JSON.parse(localStorage.getItem(key) || "[]")) }); }
    catch { setState({ owner, recipes: [] }); setMessage("Saved steps could not be read in this browser."); }
  }, [owner, key]);
  const recipes = state.owner === owner ? state.recipes : [];
  function save(value: Omit<Recipe, "id">) {
    if (!owner || state.owner !== owner) { setMessage("Wait for your workspace account to load before saving steps."); return false; }
    const name = value.name.trim();
    if (!name || name.length > 80) { setMessage("Give these steps a name of up to 80 characters."); return false; }
    if (!checkedRecipes([{ ...value, id: "check", name }]).length) { setMessage("Choose valid column changes or cleaning options before saving steps."); return false; }
    if (recipes.some(r => r.name.toLowerCase() === name.toLowerCase())) { setMessage("That name is already used. Choose another name."); return false; }
    if (recipes.length >= 20) { setMessage("You have 20 saved sets. Remove an unused set before saving more."); return false; }
    const next = [...recipes, { ...value, name, id: crypto.randomUUID() }];
    try { localStorage.setItem(key, JSON.stringify(next)); setState({ owner, recipes: next }); setMessage(`Saved “${name}”. Open Saved preparation steps on the next dataset to reuse it.`); return true; }
    catch { setMessage("Browser storage is unavailable. These steps were not saved."); return false; }
  }
  function remove(id: string) {
    if (!owner || state.owner !== owner) return;
    const next = recipes.filter(r => r.id !== id);
    try { localStorage.setItem(key, JSON.stringify(next)); setState({ owner, recipes: next }); setMessage("Saved steps removed."); }
    catch { setMessage("Could not remove saved steps."); }
  }
  return { recipes, message, save, remove };
}
export type RecipeStore = ReturnType<typeof useRecipes>;

export function SaveSteps({ store, value }: { store: RecipeStore; value: Omit<Recipe, "id" | "name"> }) {
  const [name, setName] = useState("");
  return <details className="studio-disclosure"><summary><Save size={16} /> Save these steps for another import</summary><div className="flow"><label className="field">Steps name<input value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="e.g. Monthly sales cleanup" /></label><p className="sub">Saves choices and column names in this browser for your current account; no records are stored in the preset.</p><button className="btn" disabled={!name.trim()} onClick={() => { if (store.save({ ...value, name })) setName(""); }}>Save preparation steps</button>{store.message && <p role="status" className="sub">{store.message}</p>}</div></details>;
}

export function SavedSteps({ s, store, change }: { s: Sheet; store: RecipeStore; change: (s: Sheet, label: string) => void }) {
  const [selected, setSelected] = useState(""), [error, setError] = useState(""), [preview, setPreview] = useState<ReturnType<typeof applyRecipe> | null>(null);
  const recipe = store.recipes.find(r => r.id === selected) || store.recipes[0];
  useEffect(() => { setPreview(null); setError(""); }, [s]);
  return <details className="studio-disclosure"><summary>Saved preparation steps {store.recipes.length ? `(${store.recipes.length})` : ""}</summary><div className="flow"><p className="sub">Reuse a saved cleanup or column setup on this dataset. Review the changes before applying.</p>{!recipe ? <p>No saved steps yet. Save choices from Clean data or Column settings.</p> : <><Selector label="Saved steps" value={recipe.id} choices={store.recipes.map(r => [r.id, r.name])} set={id => { setSelected(id); setPreview(null); setError(""); }} /><p className="sub">{recipe.columns ? `${recipe.columns.length} column choices` : ""}{recipe.columns && recipe.cleaning ? " · " : ""}{recipe.cleaning ? `Trim: ${recipe.cleaning.trim ? "yes" : "no"} · Duplicates: ${recipe.cleaning.dedupe ? "remove" : "keep"} · Missing: ${recipe.cleaning.fill}` : ""}</p><div className="actions wrap"><button className="btn primary" onClick={() => { try { setPreview(applyRecipe(s, recipe)); setError(""); } catch (e) { setPreview(null); setError((e as Error).message); } }}>Preview saved steps</button><button className="btn" onClick={() => { store.remove(recipe.id); setPreview(null); }}><Trash2 size={16} /> Remove saved steps</button></div></>}{error && <p role="alert" className="warning">{error}</p>}</div>{preview && recipe && <Dialog title={`Apply ${recipe.name}`} close={() => setPreview(null)}><div className="flow"><ChangePreview changes={preview.changes} /><div className="actions wrap"><button className="btn" onClick={() => setPreview(null)}>Cancel</button><button className="btn primary" disabled={!preview.changes.total} onClick={() => { change(preview.sheet, `saved steps: ${recipe.name}`); setPreview(null); }}>Apply saved steps</button></div></div></Dialog>}</details>;
}

export function CombineData({ s, datasets, create, close, upload }: { s: Sheet; datasets: { id: number; sheet: Sheet }[]; create: (s: Sheet) => void; close: () => void; upload: () => void }) {
  const [target, setTarget] = useState(datasets[0]?.id ?? -1), [mode, setMode] = useState<"append" | "left" | "inner">("append"), [leftKey, setLeft] = useState(0), [rightKey, setRight] = useState(0);
  const [error, setError] = useState(""), [result, setResult] = useState<ReturnType<typeof combineSheets> | null>(null);
  const other = datasets.find(d => d.id === target);
  function reset() { setResult(null); setError(""); }
  return <Dialog title="Combine datasets" close={close}><div className="flow"><p>Create a new dataset. Both source datasets stay unchanged.</p>{!other ? <><p>Import a second dataset first. You can then append monthly files or join on a shared column.</p><button className="btn primary" onClick={upload}>Import another dataset</button></> : <><p className="sub">Current dataset: {s.name}</p><Selector label="Second dataset" value={target} choices={datasets.map(d => [d.id, d.sheet.name])} set={v => { setTarget(+v); setRight(0); reset(); }} /><Selector label="Combine method" value={mode} choices={[["append", "Append rows — same columns"], ["left", "Join — keep all current records"], ["inner", "Join — keep matching records only"]]} set={v => { setMode(v as typeof mode); reset(); }} />{mode !== "append" && <><div className="fieldgrid"><Selector label="Current dataset key" value={leftKey} choices={s.headers.map((h, i) => [i, h])} set={v => { setLeft(+v); reset(); }} /><Selector label="Second dataset key" value={rightKey} choices={other.sheet.headers.map((h, i) => [i, h])} set={v => { setRight(+v); reset(); }} /></div><p className="sub">Keys match exactly after trimming spaces; letter case and leading zeros matter. Blank keys do not match. The second dataset must have unique nonblank keys.</p></>}<button className="btn" onClick={() => { try { setResult(combineSheets(s, other.sheet, mode, leftKey, rightKey)); setError(""); } catch (e) { setResult(null); setError((e as Error).message); } }}><Combine size={17} /> Preview combination</button>{error && <p className="warning" role="alert">{error}</p>}{result && <><p className="callout" role="status">{result.sheet.rows.length.toLocaleString()} resulting rows · {result.sheet.headers.length} columns{mode !== "append" && ` · ${result.matched} matched current rows · ${result.unmatched} unmatched${mode === "inner" ? " omitted" : " kept"}`}</p><p className="sub">First five records and up to eight columns. Appending preserves duplicate rows; Quality can review them afterward.</p><div className="gridtable"><table><thead><tr>{result.sheet.headers.slice(0, 8).map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{result.sheet.rows.slice(0, 5).map((r, i) => <tr key={i}>{r.slice(0, 8).map((v, j) => <td key={j}>{displayCell(v, result.sheet.formats?.[j]) || "—"}</td>)}</tr>)}</tbody></table></div><button className="btn primary" onClick={() => create(result.sheet)}>Create combined dataset</button></>}</>}</div></Dialog>;
}

export function DatasetNotes({ s, change }: { s: Sheet; change: (s: Sheet, label: string) => void }) {
  const [notes, setNotes] = useState(s.details || { description: "", source: "", from: "", to: "" }), [error, setError] = useState("");
  useEffect(() => { setNotes(s.details || { description: "", source: "", from: "", to: "" }); setError(""); }, [s]);
  return <details className="studio-disclosure"><summary>Dataset notes &amp; reporting period</summary><form className="flow" onSubmit={e => { e.preventDefault(); if (notes.from && parseDay(notes.from) === null || notes.to && parseDay(notes.to) === null || notes.from && notes.to && notes.from > notes.to) { setError("Choose a valid reporting period with the start on or before the end."); return; } change({ ...s, details: notes }, "dataset notes"); setError(""); }}><label className="field">Description<textarea rows={3} maxLength={2000} value={notes.description} onChange={e => setNotes({ ...notes, description: e.target.value })} placeholder="What this dataset contains and any context to keep in mind" /></label><label className="field">Source note<input maxLength={200} value={notes.source} onChange={e => setNotes({ ...notes, source: e.target.value })} placeholder="e.g. Monthly accounting export" /></label><div className="fieldgrid"><label className="field">Reporting period start<input type="date" value={notes.from} onInput={e => { const value = e.currentTarget.value; setNotes(previous => ({ ...previous, from: value })); }} /></label><label className="field">Reporting period end<input type="date" value={notes.to} onInput={e => { const value = e.currentTarget.value; setNotes(previous => ({ ...previous, to: value })); }} /></label></div><p className="sub">Notes are included in dataset recovery and backups. This period helps flag unexpected dates; it does not filter your data.</p>{error && <p className="warning" role="alert">{error}</p>}<button className="btn" disabled={JSON.stringify(notes) === JSON.stringify(s.details || { description: "", source: "", from: "", to: "" })}>Save dataset notes</button></form></details>;
}

export function UnusualValues({ s }: { s: Sheet }) {
  const result = useMemo(() => inspectValues(s), [s]);
  return <section className="studio-inspection"><h3>Unusual values to review</h3><p className="sub">{result.total.toLocaleString()} flags. These are review suggestions, not confirmed errors; no values are changed.</p><details><summary>How these checks work</summary><p className="sub">Negative sales, revenue, cost, price or amount values may be returns. Date checks flag unrecognized dates, dates outside your noted reporting period, or future dates. Numeric columns with at least eight values use the 1.5 × interquartile-range rule to flag unusually low or high values.</p></details>{!result.total ? <p className="studio-review-clear"><Check size={17} /> No values flagged by these checks.</p> : <><p className="sub">Showing the first {result.findings.length} flags. A value may have more than one reason.</p><div className="gridtable"><table><thead><tr><th>Row</th><th>Column</th><th>Value</th><th>Why review it?</th></tr></thead><tbody>{result.findings.map((f, i) => <tr key={i}><td>{f.row}</td><td>{f.column}</td><td>{f.value}</td><td>{f.reason}</td></tr>)}</tbody></table></div></>}</section>;
}

export function Readiness({ s, config, configure }: { s: Sheet; config: Config; configure: () => void }) {
  const checks = useMemo(() => readiness(s, config), [s, config]);
  return <details className="studio-disclosure"><summary>Readiness check · {checks.filter(c => c.ready).length} of 3 available</summary><div className="flow"><p className="sub">Uses your current analysis settings, filters and forecast exclusions. Quality issues still need your review.</p>{checks.map(c => <div className="studio-readiness-row" key={c.name}>{c.ready ? <Check className="ready" /> : <CircleAlert className="review" />}<div><h4>{c.name} · {c.ready ? "Ready" : "Needs preparation"}</h4><p className="sub">{c.detail}</p></div></div>)}<button className="btn" onClick={configure}>Review analysis settings</button></div></details>;
}
