"use client";
import { useEffect, useMemo, useState } from "react";
import { text, type Sheet, type Config } from "../lib/analytics";
import { cloudBuild } from "../lib/deployment";
export function Filters({ sheet, config, change }: { sheet: Sheet; config: Config; change: (c: Config) => void }) {
  const [column, setColumn] = useState(0), [value, setValue] = useState("");
  const values = useMemo(() => [...new Set(sheet.rows.map(r => text(r[column])))].sort().slice(0, 500), [sheet, column]);
  const filters = config.filters || [];
  return <div className="filterbar">
    {config.date >= 0 && <><label>From<input type="date" value={config.from || ""} max={config.to || undefined} onChange={e => change({ ...config, time: "custom", from: e.target.value })} /></label>
      <label>To<input type="date" value={config.to || ""} min={config.from || undefined} onChange={e => change({ ...config, time: "custom", to: e.target.value })} /></label></>}
    <label>Filter column<select value={column} onChange={e => { setColumn(+e.target.value); setValue(""); }}>{sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}</select></label>
    <label>Equals<input list="filter-values" value={value} placeholder="Choose or type a value" onChange={e => setValue(e.target.value)} /><datalist id="filter-values">{values.map(v => <option key={v} value={v} />)}</datalist></label>
    <button className="btn" disabled={!value} onClick={() => { change({ ...config, filters: [...filters.filter(f => f.column !== column), { column, value }] }); setValue(""); }}>Add filter</button>
    <button className="btn" onClick={() => change({ ...config, filters: [], filter: "", from: "", to: "", time: "all" })}>Reset filters</button>
    <div className="filterchips">{config.filter && <button className="chip" onClick={() => change({ ...config, filter: "" })}>{sheet.headers[config.group]}: {config.filter} ×</button>}{filters.map((f, i) => <button className="chip" key={i} onClick={() => change({ ...config, filters: filters.filter((_, j) => i !== j) })}>{sheet.headers[f.column]}: {f.value} ×</button>)}</div>
  </div>;
}
export function ServiceStatus() {
  const [state, set] = useState(cloudBuild ? "Connecting to cloud server" : "Checking local server"), [model, setModel] = useState("");
  async function check() {
    set(cloudBuild ? "Connecting · the free server may need a minute to wake up" : "Checking local server");
    try {
      const response = await fetch("/health", { signal: AbortSignal.timeout(cloudBuild ? 75000 : 5000) });
      const data = await response.json();
      set(response.ok && data.application === "BIZINTEL AI" ? (cloudBuild ? "Cloud server online · v" : "Local server online · v") + (data.version || "1") : "Unexpected server response");
    } catch { set(cloudBuild ? "Server is waking up or unavailable · retry shortly" : "Server offline · run Start-BIZINTEL.cmd, then retry"); }
  }
  useEffect(() => { void check(); if (cloudBuild) return; const timer = setInterval(() => void check(), 60000); return () => clearInterval(timer); }, []);
  async function models() {
    setModel("Checking Ollama…");
    try { const response = await fetch("/api/device/models", { method: "POST", headers: { "Content-Type": "application/json", "X-Bizintel": "1" }, body: "{}", signal: AbortSignal.timeout(7000) });
      const data = await response.json(); setModel(response.ok ? (data.models?.length ? "Ollama ready: " + data.models.join(", ") : "Ollama online; install a local model to use it") : data.error || "Ollama unavailable");
    } catch { setModel("Ollama unavailable. Start Ollama locally or use Quick answers."); }
  }
  return <details className="services"><summary>{state}</summary><p>Quick answers: ready · no model download needed.</p><div className="actions wrap"><button className="btn" onClick={() => void check()}>Retry server</button>{!cloudBuild && <button className="btn" onClick={() => void models()}>Check Ollama</button>}</div>{model && <p role="status">{model}</p>}<p className="sub">{cloudBuild ? "Free hosting may sleep between visits. Saved reports stay in your cloud account. Import files here; live Tally, Marg and Ollama connections use the Windows edition." : "Tally and Marg require their running service and your connection settings. Use Connect software to preview a read-only import."}</p></details>;
}
