import { empty, numeric, parseDay, clean, profile, analyse, predict, type Config, type Sheet, type ColumnFormat, type Cell } from "./analytics.ts";
import { maxRows, maxCells } from "./deployment.ts";

export function prepareColumns(sheet: Sheet, headers: string[], formats: ColumnFormat[]): Sheet {
  const names = headers.map(h => h.trim());
  if (names.length !== sheet.headers.length || formats.length !== names.length) throw Error("Every column needs a name and format.");
  if (names.some(n => !n || n.length > 100)) throw Error("Use column names between 1 and 100 characters.");
  if (new Set(names.map(n => n.toLowerCase())).size !== names.length) throw Error("Give each column a unique name.");
  const rows = sheet.rows.map((row, r) => row.map((value, i): Cell => {
    if (empty(value)) return value;
    const type = formats[i].type;
    if (type === "auto") return value;
    if (type === "text") return String(value);
    if (type === "date") {
      const date = parseDay(value);
      if (date === null) throw Error(`Row ${r + 1}, ${names[i]}: “${String(value).slice(0, 40)}” is not a supported date. Use YYYY-MM-DD or DD-MM-YYYY.`);
      return new Date(date).toISOString().slice(0, 10);
    }
    const number = numeric(value);
    if (number === null) throw Error(`Row ${r + 1}, ${names[i]}: “${String(value).slice(0, 40)}” is not a number. Correct it or choose Text.`);
    return number;
  }));
  return { ...sheet, headers: names, formats: formats.map(f => ({ ...f })), rows };
}

export function displayCell(value: Cell, format?: ColumnFormat): string {
  if (format?.type === "currency") {
    const number = numeric(value);
    if (number !== null) return new Intl.NumberFormat("en-IN", { style: "currency", currency: format.currency || "INR", maximumFractionDigits: 2 }).format(number);
  }
  if (format?.type === "date") {
    const day = parseDay(value);
    if (day !== null) return new Date(day).toISOString().slice(0, 10);
  }
  if (format?.type === "text") return String(value ?? "");
  return typeof value === "number" ? value.toLocaleString("en-IN", { maximumFractionDigits: 5 }) : String(value ?? "");
}

export type CleanOptions = { trim: boolean; dedupe: boolean; fill: "keep" | "drop" | "median" | "fill" };
export type ColumnStep = { from: string; to: string; format: ColumnFormat };
export type Recipe = { id: string; name: string; columns?: ColumnStep[]; cleaning?: CleanOptions };
export type Change = { row: number | "Header" | "Format"; column: string; before: string; after: string };
const raw = (value: Cell | undefined) => value == null || value === "" ? "(blank)" : String(value);
const normalName = (value: string) => value.trim().toLowerCase();

export function cleaningPreview(sheet: Sheet, options: CleanOptions) {
  const next = { ...clean(sheet, options.trim, options.dedupe, options.fill), name: sheet.name };
  const seen = new Set<string>(), indices: number[] = [], removed = new Map<number, string>();
  sheet.rows.forEach((row, index) => {
    const normal = options.trim ? row.map(v => typeof v === "string" ? v.trim() || null : v) : row;
    const key = JSON.stringify(normal);
    if (options.dedupe && seen.has(key)) { removed.set(index, "Removed: exact duplicate"); return; }
    seen.add(key);
    if (options.fill === "drop" && normal.some(empty)) { removed.set(index, "Removed: incomplete record"); return; }
    indices.push(index);
  });
  return { sheet: next, indices, removed };
}

export function compareChanges(before: Sheet, after: Sheet, indices = after.rows.map((_, i) => i), removed = new Map<number, string>()) {
  const items: Change[] = []; let total = 0, cells = 0;
  const add = (item: Change) => { total++; if (items.length < 200) items.push(item); };
  before.headers.forEach((header, i) => {
    if (header !== after.headers[i]) add({ row: "Header", column: header, before: header, after: after.headers[i] });
    const a = before.formats?.[i] || { type: "auto" }, b = after.formats?.[i] || { type: "auto" };
    const label = (f: ColumnFormat) => f.type + (f.type === "currency" ? " (" + (f.currency || "INR") + ")" : "");
    if (label(a) !== label(b)) add({ row: "Format", column: after.headers[i], before: label(a), after: label(b) });
  });
  for (const [index, reason] of removed) add({ row: index + 1, column: "Entire record", before: before.rows[index].slice(0, 6).map(raw).join(" · "), after: reason });
  after.rows.forEach((row, index) => row.forEach((value, column) => {
    const original = before.rows[indices[index]]?.[column];
    const typeChanged = !empty(original) && !empty(value) && typeof value !== typeof original;
    const kind = (v: Cell | undefined) => typeof v === "string" ? "text" : typeof v;
    if (value !== original) { cells++; add({ row: indices[index] + 1, column: after.headers[column], before: raw(original) + (typeChanged ? ` [${kind(original)}]` : ""), after: raw(value) + (typeChanged ? ` [${kind(value)}]` : "") }); }
  }));
  return { items, total, cells, removed: removed.size };
}

export function applyRecipe(sheet: Sheet, recipe: Recipe) {
  let next = sheet;
  if (recipe.columns?.length) {
    const names = sheet.headers.map(normalName), headers = sheet.headers.slice(), formats = sheet.headers.map((_, i) => sheet.formats?.[i] || { type: "auto" as const });
    for (const step of recipe.columns) {
      const matches = names.map((n, i) => n === normalName(step.from) ? i : -1).filter(i => i >= 0);
      if (matches.length !== 1) throw Error(`Saved steps need a single “${step.from}” column. Check the selected dataset.`);
      headers[matches[0]] = step.to; formats[matches[0]] = step.format;
    }
    next = prepareColumns(sheet, headers, formats);
  }
  const result = recipe.cleaning ? cleaningPreview(next, recipe.cleaning) : { sheet: next, indices: next.rows.map((_, i) => i), removed: new Map<number, string>() };
  if (!result.sheet.rows.length) throw Error("These steps remove every record. Adjust the cleaning choices first.");
  return { ...result, changes: compareChanges(sheet, result.sheet, result.indices, result.removed) };
}

export function checkedRecipes(value: unknown): Recipe[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).filter((r): r is Recipe => !!r && typeof r.id === "string" && typeof r.name === "string" && r.name.length <= 80
    && (!r.cleaning || typeof r.cleaning.trim === "boolean" && typeof r.cleaning.dedupe === "boolean" && ["keep", "drop", "median", "fill"].includes(r.cleaning.fill))
    && (!r.columns || Array.isArray(r.columns) && r.columns.length <= 200 && r.columns.every((c: ColumnStep) => c && typeof c.from === "string" && c.from.trim().length > 0 && typeof c.to === "string" && c.to.trim().length > 0 && c.to.length <= 100 && c.format && ["auto", "text", "number", "currency", "date"].includes(c.format.type) && (!c.format.currency || ["INR", "USD", "EUR", "GBP"].includes(c.format.currency))))
    && !!(r.cleaning || r.columns?.length));
}

function enforceSize(rows: number, columns: number) {
  if (rows > maxRows || columns > 200 || rows * columns > maxCells) throw Error(`Combined data exceeds the limit of ${maxRows.toLocaleString()} rows, 200 columns or ${maxCells.toLocaleString()} cells. Use smaller datasets.`);
  if (!rows) throw Error("No matching records. Try keeping all records from the current dataset.");
}
export function combineSheets(left: Sheet, right: Sheet, mode: "append" | "left" | "inner", leftKey = 0, rightKey = 0) {
  if (mode === "append") {
    const l = left.headers.map(normalName), r = right.headers.map(normalName);
    if (new Set(l).size !== l.length || new Set(r).size !== r.length || l.length !== r.length || l.some(n => !r.includes(n))) throw Error("Appending requires the same unique column names. Rename or prepare columns first; column order may differ.");
    enforceSize(left.rows.length + right.rows.length, l.length);
    const mapping = l.map(n => r.indexOf(n)), lp = profile(left), rp = profile(right);
    const formats = l.map((_, i) => {
      const a = left.formats?.[i], b = right.formats?.[mapping[i]], at = lp.fields[i].type, bt = rp.fields[mapping[i]].type;
      if (at !== "Empty" && bt !== "Empty" && at !== bt) throw Error(`“${left.headers[i]}” has different data types. Prepare matching formats before appending.`);
      if ((a?.type === "currency" || b?.type === "currency") && (a?.type !== "currency" || b?.type !== "currency" || (a.currency || "INR") !== (b.currency || "INR"))) throw Error(`“${left.headers[i]}” needs the same currency format in both datasets.`);
      return a || b || { type: "auto" as const };
    });
    return { sheet: { name: `${left.name} + ${right.name}`.slice(0, 250), headers: left.headers.slice(), formats, rows: [...left.rows.map(r => r.slice()), ...right.rows.map(row => mapping.map(i => row[i]))], source: "Combined data", details: { description: `Appended ${right.name} to ${left.name}.`, source: `${left.name}; ${right.name}`.slice(0, 200), from: "", to: "" } } as Sheet, matched: 0, unmatched: 0 };
  }
  if (!Number.isInteger(leftKey) || !Number.isInteger(rightKey) || !left.headers[leftKey] || !right.headers[rightKey]) throw Error("Choose a matching column in each dataset.");
  const key = (value: Cell) => empty(value) ? null : String(value).trim();
  const lookup = new Map<string, typeof right.rows[number]>();
  right.rows.forEach(row => { const value = key(row[rightKey]); if (value === null) return; if (lookup.has(value)) throw Error(`The second dataset repeats “${value.slice(0, 40)}” in its matching column. Use unique keys to avoid multiplying records.`); lookup.set(value, row); });
  const extra = right.headers.map((_, i) => i).filter(i => i !== rightKey), headers = left.headers.slice(), used = new Set(headers.map(normalName));
  extra.forEach(i => { let name = right.headers[i], count = 2; while (used.has(normalName(name))) name = `${right.headers[i]} (${count++})`; used.add(normalName(name)); headers.push(name); });
  enforceSize(left.rows.length, headers.length);
  let matched = 0, unmatched = 0;
  const rows = left.rows.flatMap(row => { const value = key(row[leftKey]), match = value === null ? undefined : lookup.get(value); if (match) matched++; else unmatched++; return !match && mode === "inner" ? [] : [[...row, ...extra.map(i => match?.[i] ?? null)]]; });
  enforceSize(rows.length, headers.length);
  return { sheet: { name: `${left.name} joined`.slice(0, 250), headers, rows, formats: [...left.headers.map((_, i) => left.formats?.[i] || { type: "auto" as const }), ...extra.map(i => right.formats?.[i] || { type: "auto" as const })], source: "Combined data", details: { description: `Joined ${right.name} on ${left.headers[leftKey]} / ${right.headers[rightKey]}. ${mode === "left" ? "Kept all left records." : "Kept matching records."}`, source: `${left.name}; ${right.name}`.slice(0, 200), from: "", to: "" } } as Sheet, matched, unmatched };
}

export function inspectValues(sheet: Sheet, today = new Date().toISOString().slice(0, 10)) {
  const p = profile(sheet), findings: { row: number; column: string; value: string; reason: string }[] = [];
  let total = 0;
  const add = (row: number, column: string, value: Cell, reason: string) => { total++; if (findings.length < 200) findings.push({ row: row + 1, column, value: raw(value), reason }); };
  const now = parseDay(today), from = parseDay(sheet.details?.from), to = parseDay(sheet.details?.to);
  p.fields.forEach((field, column) => {
    const date = field.type === "Date" || /\bdate\b/i.test(field.name.replace(/[_-]/g, " "));
    const number = field.type === "Number";
    const values = number ? sheet.rows.map(r => numeric(r[column])).filter((n): n is number => n !== null).sort((a, b) => a - b) : [];
    const q1 = values[Math.floor((values.length - 1) * .25)], q3 = values[Math.floor((values.length - 1) * .75)], iqr = q3 - q1;
    sheet.rows.forEach((row, index) => {
      const value = row[column]; if (empty(value)) return;
      if (date) { const day = parseDay(value); if (day === null) add(index, field.name, value, "Unrecognized date"); else if (from !== null && day < from || to !== null && day > to) add(index, field.name, value, "Outside the noted reporting period"); else if (now !== null && day > now) add(index, field.name, value, "Future date — check whether it is expected"); }
      if (number) { const n = numeric(value); if (n === null) return; if (n < 0 && /sales|revenue|amount|cost|price/i.test(field.name)) add(index, field.name, value, "Negative amount — may represent a return or adjustment"); if (values.length >= 8 && (n < q1 - 1.5 * iqr || n > q3 + 1.5 * iqr)) add(index, field.name, value, "Outside the typical range (1.5 × IQR)"); }
    });
  });
  return { findings, total };
}

export function readiness(sheet: Sheet, config: Config) {
  const p = profile(sheet), a = analyse(sheet, config), forecast = predict(a, 1, "Auto", config.forecast);
  const validMeasure = config.value >= 0 && p.fields[config.value]?.type === "Number" && a.stats.valid > 0;
  const validDates = config.date >= 0 && sheet.rows.some(row => parseDay(row[config.date]) !== null);
  return [
    { name: "Dashboard", ready: !!a.rows.length, detail: !a.rows.length ? "No records match the current filters." : validMeasure ? `Ready to analyze ${sheet.headers[config.value]}.` : "Ready for row counts. Choose a numeric measure for value-based insights." },
    { name: "Forecast", ready: !!forecast && validMeasure && validDates, detail: !validMeasure ? "Choose a numeric measure in analysis settings." : !validDates ? "Choose a valid date column in analysis settings." : !forecast ? `Need at least four usable ${a.weekly ? "weeks" : "months"} after filters and forecast exclusions.` : `Ready with ${a.history.length} observed ${a.weekly ? "weeks" : "months"}. Estimates remain uncertain.` },
    { name: "Report", ready: !!a.rows.length, detail: a.rows.length ? `${a.rows.length.toLocaleString()} records match your current analysis filters.` : "Reset filters or import records before creating a report." },
  ];
}
