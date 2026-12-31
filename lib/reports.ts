import { analyse, initial, profile, predict, metricName, type WorkspaceDoc, type Snapshot, type Config, type Sheet, type Cell } from "./analytics";
import { verify } from "./files";
import { scenarioRows } from "./forecast-view";
import { serviceFetch } from "./service";
export function download(name: string, content: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function checkedConfig(sheet: Sheet, value: unknown): Config {
  const c = { ...initial(sheet), ...(value && typeof value === "object" ? value : {}) } as Config;
  for (const key of ["value", "cost", "date", "group", "order"] as const) {
    if (!Number.isInteger(c[key]) || c[key] < -1 || c[key] >= sheet.headers.length) c[key] = -1;
  }
  if (!["all", "1", "3", "6", "12", "custom"].includes(c.time)) c.time = "all";
  c.unit = typeof c.unit === "string" ? c.unit.slice(0, 10) : "";
  c.filter = typeof c.filter === "string" ? c.filter : "";
  for (const key of ["from", "to"] as const) if (typeof c[key] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(c[key]!)) c[key] = "";
  c.filters = Array.isArray(c.filters) ? c.filters.filter(f => Number.isInteger(f.column) && f.column >= 0 && f.column < sheet.headers.length && typeof f.value === "string").slice(0, 20) : [];
  if (c.forecast) c.forecast = {
    horizon: [1, 3, 6, 12].includes(c.forecast.horizon) ? c.forecast.horizon : 3,
    model: ["Auto", "Linear trend", "Moving average", "Last value"].includes(c.forecast.model) ? c.forecast.model : "Auto",
    excludeLatest: !!c.forecast.excludeLatest, gaps: c.forecast.gaps === "zero" ? "zero" : "skip",
    adjustment: Number.isFinite(c.forecast.adjustment) ? Math.max(-50, Math.min(50, c.forecast.adjustment!)) : 10,
    target: Number.isFinite(c.forecast.target) && c.forecast.target! > 0 ? Math.min(1e15, c.forecast.target!) : undefined,
  };
  return c;
}
export function checkedDocs(value: unknown): WorkspaceDoc[] {
  if (!Array.isArray(value) || value.length > 100) throw Error("Backup must contain up to 100 datasets.");
  return value.map((doc: WorkspaceDoc) => {
    const sheet = verify(doc.sheet), config = checkedConfig(sheet, doc.config);
    const history = (Array.isArray(doc.history) ? doc.history : []).slice(-10).map((h: Snapshot) => {
      const s = verify(h.sheet); return { sheet: s, config: checkedConfig(s, h.config), label: typeof h.label === "string" ? h.label.slice(0, 100) : undefined, at: typeof h.at === "string" && Number.isFinite(Date.parse(h.at)) ? h.at : undefined };
    });
    return { sheet, config, history, saved: !!doc.saved, lastOpened: typeof doc.lastOpened === "string" && Number.isFinite(Date.parse(doc.lastOpened)) ? doc.lastOpened : undefined };
  });
}
export function reportTables(sheet: Sheet, config: Config) {
  const a = analyse(sheet, config), p = profile(sheet), f = config.forecast || { horizon: 3, model: "Auto", excludeLatest: false, gaps: "skip" as const };
  const forecast = predict(a, f.horizon, f.model, f);
  const meta: Cell[][] = [
    ["BIZINTEL AI", "Business report"], ["Dataset", sheet.name], ["Source", sheet.source || "Imported"],
    ["Period", a.periodTitle], ["Measure", metricName(sheet, config)], ["Currency (display only)", config.unit || "None"],
    ["Group filter", config.filter || "All"], ...(config.filters || []).map(x => ["Filter: " + sheet.headers[x.column], x.value]),
    ["Selected rows", a.rows.length], ["Total", a.stats.total], ["Gross profit", config.cost >= 0 ? a.stats.profit : "Not configured"],
    ["Orders / rows", a.stats.count], ["Average order / record", a.stats.avg],
    ["Total definition", "Sum of the selected measure; missing values contribute zero. Row count if no measure."],
    ["Profit definition", "Total measure minus total cost per row. A per-unit cost must be converted before import."],
    ["Order definition", config.order >= 0 ? "Distinct nonblank values in " + sheet.headers[config.order] : "Selected row count"],
    ["Quality scope", "Full active table"], ["Missing cells", p.missing], ["Repeated rows", p.dupes.size],
    ["Forecast model", forecast?.chosen.name || "Insufficient history"], ["Forecast horizon", f.horizon],
    ["Latest period", f.excludeLatest ? "Excluded by user" : "Included; may be incomplete"], ["Missing periods", f.gaps === "zero" ? "Explicitly filled with zero" : "Skipped, not treated as zero"],
    ["Forecast MAE", forecast?.chosen.mae ?? "Unavailable"],
    ["Forecast interpretation", "Estimates, not guarantees. Error ranges are withheld when validation is insufficient."],
    ["Scenario adjustment", `${f.adjustment ?? 10}% of baseline magnitude; fixed assumption, not compounded`],
    ["Target per period", f.target ?? "Not set"],
  ];
  return { Summary: meta, Data: [sheet.headers, ...a.rows], Forecast: [["Period", "Estimate", "Model", "One-step lower", "One-step upper"], ...(forecast?.future.map(x => [x.label, x.v, forecast.chosen.name, x.lower, x.upper]) || [])],
    Scenarios: [["Period", "Baseline", "Assumed scenario", "Difference", "Target", "Target gap"], ...(forecast ? scenarioRows(forecast, f.adjustment ?? 10, f.target).map(x => [x.label, x.v, x.scenario, x.difference, x.target, x.gap]) : [])],
    Accuracy: [["Period", "Actual", "Prediction", "Signed error"], ...(forecast?.backtest.map(x => [x.label, x.actual, x.estimate, x.error]) || [])],
    Quality: [["Column", "Type", "Missing", "Unique"], ...p.fields.map(x => [x.name, x.type, x.blanks, x.unique])] };
}
type XLSX = { utils: { book_new: () => unknown; aoa_to_sheet: (rows: Cell[][]) => unknown; book_append_sheet: (book: unknown, sheet: unknown, name: string) => void }; writeFile: (book: unknown, name: string) => void };
let loader: Promise<XLSX> | undefined;
async function spreadsheet() {
  if (!loader) loader = new Promise((resolve, reject) => {
    const loaded = () => resolve((window as unknown as { XLSX: XLSX }).XLSX);
    if ((window as unknown as { XLSX?: XLSX }).XLSX) return loaded();
    const script = document.createElement("script"); script.src = "/common/xlsx.js"; script.onload = loaded; script.onerror = () => { loader = undefined; reject(Error("Excel exporter could not load")); }; document.head.appendChild(script);
  });
  return loader;
}
export async function exportExcel(sheet: Sheet, config: Config) {
  const xlsx = await spreadsheet(), workbook = xlsx.utils.book_new();
  for (const [name, rows] of Object.entries(reportTables(sheet, config))) xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(rows), name);
  xlsx.writeFile(workbook, "BIZINTEL-report.xlsx");
}
export async function exportPDF(sheet: Sheet, config: Config) {
  const { Summary, Forecast, Quality, Scenarios, Accuracy } = reportTables(sheet, config);
  const response = await serviceFetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json", "X-Bizintel": "1" },
    body: JSON.stringify({ tables: { Summary, Forecast, Scenarios, Accuracy, Quality } }) }, undefined, 30000);
  if (!response.ok) { const data = await response.json(); throw Error(data.detail || data.error || "PDF export failed"); }
  const url = URL.createObjectURL(await response.blob()), a = document.createElement("a");
  a.href = url; a.download = "BIZINTEL-report.pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function printReport(sheet: Sheet, config: Config) {
  const view = window.open("", "_blank");
  if (!view) throw Error("Allow the report window to open, then retry.");
  const escape = (v: Cell) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const tables = reportTables(sheet, config);
  // Detailed data remains available in Excel/CSV; the PDF is a bounded business summary.
  const sections = Object.entries(tables).filter(([name]) => name !== "Data").map(([name, rows]) => `<h2>${name}</h2><table>${rows.map(row => `<tr>${row.map(v => `<td>${escape(v)}</td>`).join("")}</tr>`).join("")}</table>`).join("");
  view.document.write(`<!doctype html><html><head><title>BIZINTEL business report</title><style>body{font:12px Arial,sans-serif;color:#14213a;margin:32px}h1{color:#244bcc}h2{margin-top:24px}table{width:100%;border-collapse:collapse}td{padding:7px;border:1px solid #ccd3df;overflow-wrap:anywhere}tr{break-inside:avoid}tr:nth-child(even){background:#f5f7fc}button{padding:10px 18px}@media print{button{display:none}body{margin:10mm}}</style></head><body><h1>BIZINTEL AI · Business report</h1><p>${escape(sheet.name)} · ${escape(new Date().toISOString())}</p><button id="print">Print / Save as PDF</button>${sections}<p>Detailed filtered records are included in the Excel and CSV exports.</p></body></html>`);
  view.document.close(); view.document.getElementById("print")!.onclick = () => view.print();
}
