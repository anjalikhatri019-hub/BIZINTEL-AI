export type Cell = string | number | boolean | null;
export type Row = Cell[];
export type ColumnFormat = { type: "auto" | "text" | "number" | "currency" | "date"; currency?: string };
export type Sheet = {
  name: string;
  headers: string[];
  rows: Row[];
  source?: string;
  note?: string;
  formats?: ColumnFormat[];
  details?: { description: string; source: string; from: string; to: string };
};
export type Config = {
  value: number;
  cost: number;
  date: number;
  group: number;
  unit: string;
  time: string;
  filter: string;
  order: number;
  from?: string;
  to?: string;
  filters?: { column: number; value: string }[];
  forecast?: { horizon: number; model: string; excludeLatest: boolean; gaps: "skip" | "zero"; adjustment?: number; target?: number };
};
export type Meta = {
  id: string;
  name: string;
  when: string;
  rows: number;
  kind: "dataset" | "report";
};
export type Snapshot = { sheet: Sheet; config: Config; label?: string; at?: string };
export type WorkspaceDoc = Snapshot & { history?: Snapshot[]; saved?: boolean; lastOpened?: string };
export const empty = (v: unknown) =>
  v === null || v === undefined || String(v).trim() === "";
export const text = (v: unknown) => (empty(v) ? "(Missing)" : String(v));
export const fmt = (v: number, d = 2) =>
  v.toLocaleString("en-IN", { maximumFractionDigits: d });
export const money = (v: number, unit: string, compact = false) => {
  if (!Number.isFinite(v)) return "—";
  const x = Math.abs(v),
    div =
      compact && x >= 1000000
        ? unit === "₹"
          ? x >= 1e7
            ? 1e7
            : 1e5
          : 1e6
        : compact && x >= 10000
          ? 1e3
          : 1;
  const suffix =
    div === 1
      ? ""
      : div === 1e7
        ? "Cr"
        : div === 1e6
          ? "M"
          : div === 1e5
            ? "L"
            : "K";
  return (
    (v < 0 ? "−" : "") +
    unit +
    (x / div).toLocaleString(unit === "₹" ? "en-IN" : "en-US", {
      minimumFractionDigits:
        unit && div === 1 && Math.abs(x - Math.round(x)) > 0.001 ? 2 : 0,
      maximumFractionDigits: div > 1 ? 1 : 2,
    }) +
    suffix
  );
};
export function numeric(v: Cell | undefined): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v
    .trim()
    .replace(/^(INR|USD|EUR|GBP|Rs\.?)\s*/i, "")
    .replace(/[₹$€£]/g, "")
    .replace(/^\((.+)\)$/, "-$1")
    .trim();
  if (
    !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d*\.\d+)(?:\.\d+)?%?$/.test(
      s,
    )
  )
    return null;
  const n = Number(s.replace(/,|%/g, "")) / (s.endsWith("%") ? 100 : 1);
  return Number.isFinite(n) ? n : null;
}
export function parseDay(v: Cell | undefined): number | null {
  if (typeof v !== "string") return null;
  let y = 0,
    m = 0,
    d = 0;
  const iso = v.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T].*)?$/),
    ind = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (iso) {
    y = +iso[1];
    m = +iso[2];
    d = +iso[3];
  } else if (ind) {
    y = +ind[3];
    m = +ind[2];
    d = +ind[1];
  } else if (/^\d{1,2}[ -][A-Za-z]{3,9}[ -]\d{4}$/.test(v.trim())) {
    const stamp = Date.parse(v.trim() + " UTC");
    return isFinite(stamp) ? stamp : null;
  } else return null;
  const t = Date.UTC(y, m - 1, d),
    date = new Date(t);
  return date.getUTCDate() === d && date.getUTCMonth() === m - 1 ? t : null;
}
const label = (h: string) => h.toLowerCase().replace(/[_-]/g, " ");
const isCode = (h: string) =>
  /\b(page|id|code|pin|phone|mobile|sku|postcode|zip|number|hsn|gstin|no)\b/.test(
    label(h),
  );
export function profile(s: Sheet) {
  const dupes = new Set<number>(),
    missingRows = new Set<number>(),
    seen = new Set<string>();
  s.rows.forEach((r, i) => {
    const k = JSON.stringify(r);
    if (seen.has(k)) dupes.add(i);
    else seen.add(k);
    if (r.some(empty)) missingRows.add(i);
  });
  let missing = 0;
  const fields = s.headers.map((name, i) => {
    const known = s.rows.map((r) => r[i]).filter((v) => !empty(v));
    const blanks = s.rows.length - known.length;
    missing += blanks;
    const unique = new Set(known).size;
    const dates = known.length > 0 && known.every((v) => parseDay(v) !== null);
    const nums = known.map(numeric).filter((n): n is number => n !== null);
    const inferred = !known.length
      ? "Empty"
      : dates
        ? "Date"
        : known.every((v) => typeof v === "boolean")
          ? "Boolean"
          : isCode(name)
            ? "Identifier"
            : nums.length === known.length
              ? "Number"
              : nums.length > 0
                ? "Mixed"
                : "Text";
    const format = s.formats?.[i]?.type;
    const type = format === "text" ? "Text" : format === "date" ? "Date" : format === "number" || format === "currency" ? "Number" : inferred;
    const total = nums.reduce((a, b) => a + b, 0);
    return {
      name,
      i,
      blanks,
      unique,
      type,
      total,
      min: nums.reduce((a, b) => Math.min(a, b), Infinity),
      max: nums.reduce((a, b) => Math.max(a, b), -Infinity),
      mean: total / nums.length,
      count: nums.length,
    };
  });
  return { fields, missing, missingRows, dupes };
}
export function defaults(s: Sheet): Config {
  const { fields } = profile(s);
  const find = (re: RegExp) =>
    fields.find((f) => f.type === "Number" && re.test(label(f.name)))?.i;
  const value =
    s.headers[0] === "Page" && s.headers[1] === "Text"
      ? -1
      : ((s.source === "Tally" ? 4 : undefined) ??
        (s.source === "Marg"
          ? find(/^stock$|^balance$|^amount$/)
          : undefined) ??
        find(
          /\b(sales|revenue|turnover|income)\b(?! (date|rep|person|quantity|qty|units|cost|tax))/,
        ) ??
        find(/amount|total|value|price|profit|balance/) ??
        find(/./) ??
        -1);
  const expense = find(/cost|expense|cogs/);
  const groupFields = fields.filter((f) =>
    ["Text", "Boolean", "Mixed"].includes(f.type),
  );
  const group =
    s.source === "Tally"
      ? 3
      : s.headers[0] === "Page" && s.headers[1] === "Text"
        ? 0
        : (groupFields.find((f) =>
            /category|segment|region|department|industry/.test(label(f.name)),
          )?.i ??
          groupFields.find((f) => f.unique < Math.max(12, s.rows.length * 0.8))
            ?.i ??
          groupFields[0]?.i ??
          -1);
  const name = s.headers[value] || "";
  const selectedCurrency = s.formats?.[value]?.type === "currency" ? s.formats[value].currency || "INR" : undefined;
  const unit = selectedCurrency ? ({ INR: "₹", USD: "$", EUR: "€", GBP: "£" } as Record<string, string>)[selectedCurrency] || "" : /usd|\$/i.test(name)
    ? "$"
    : /eur|€/i.test(name)
      ? "€"
      : /gbp|£/i.test(name)
        ? "£"
        : /inr|₹|rupee/i.test(name)
          ? "₹"
          : "";
  return {
    value,
    cost:
      expense !== undefined &&
      expense !== value &&
      /sales|revenue|turnover|income|amount/i.test(name)
        ? expense
        : -1,
    date: fields.find((f) => f.type === "Date")?.i ?? -1,
    group,
    unit,
    time: "all",
    filter: "",
    order:
      fields.find((f) =>
        /(invoice|order|transaction).*(id|number|no\b)/i.test(f.name),
      )?.i ?? -1,
  };
}
export function sample(): Sheet {
  let seed = 577;
  const rnd = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const products = [
    ["Electronics", "Headphones", 2499],
    ["Electronics", "USB hub", 1199],
    ["Home & living", "Reading lamp", 1600],
    ["Home & living", "Desk chair", 3450],
    ["Apparel", "Linen shirt", 1290],
    ["Accessories", "Laptop sleeve", 820],
    ["Stationery", "Planner", 495],
  ];
  const factors = [
    1.03, 1.18, 1.07, 1.21, 1.32, 1.18, 1.29, 1.43, 1.35, 1.54, 1.42, 1.61,
  ];
  const rows: Row[] = [];
  for (let k = 0; k < 24; k++) {
    const how = Math.floor((k < 12 ? 83 : 98) * factors[k % 12]);
    for (let j = 0; j < how; j++) {
      const [cat, item, unit] = products[Math.floor(rnd() * products.length)],
        qty = 1 + Math.floor(2.6 * rnd());
      const sales = Math.round(Number(unit) * qty * (0.93 + rnd() * 0.13));
      rows.push([
        "BI-" + (40001 + rows.length),
        new Date(Date.UTC(2024, 11 + k, 1 + Math.floor((j / how) * 28)))
          .toISOString()
          .slice(0, 10),
        ["Mumbai", "Delhi", "Jabalpur", "Bengaluru", "Indore", "Pune"][
          Math.floor(rnd() * 6)
        ],
        cat,
        item,
        qty,
        sales,
        Math.round(sales * (0.53 + 0.3 * rnd())),
        ["UPI", "Card", "Cash"][Math.floor(rnd() * 3)],
      ]);
    }
  }
  return {
    name: "Retail sales",
    source: "Sample data",
    headers: [
      "Order ID",
      "Order date",
      "City",
      "Category",
      "Product",
      "Units",
      "Revenue (INR)",
      "Cost (INR)",
      "Payment",
    ],
    rows,
  };
}
export function initial(s: Sheet) {
  const c = defaults(s);
  if (s.source === "Sample data") c.time = "12";
  return c;
}
export const stamp = (n: number) => new Date(n).toISOString().slice(0, 10);
export const MONTH = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const monthKey = (t: number) => {
  const d = new Date(t);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};
export const dateAt = (i: number) => Date.UTC(Math.floor(i / 12), i % 12, 1);
export const timeLabel = (i: number) =>
  MONTH[i % 12] + " " + Math.floor(i / 12);
export const metricName = (s: Sheet, c: Config) =>
  s.headers[c.value]
    ?.replace(/\s*\((?:INR|USD|GBP|EUR|₹|£|€|\$)\)$/i, "")
    .trim() || "Records";
export const salesLike = (s: Sheet, c: Config) =>
  /sales|revenue|turnover/i.test(s.headers[c.value] || "");
export const measure = (row: Row, c: Config) =>
  c.value === -1 ? 1 : (numeric(row[c.value]) ?? 0);
export const pct = (cur: number, prev: number) =>
  prev === 0 ? null : (100 * (cur - prev)) / Math.abs(prev);
export const diffText = (pct: number) =>
  (pct > 0 ? "+" : "") + fmt(pct, 1) + "%";
export function analyse(s: Sheet, c: Config) {
  const months =
    c.date < 0
      ? []
      : s.rows
          .map((r) => parseDay(r[c.date]))
          .filter((v): v is number => v !== null)
          .map(monthKey);
  const end = months.reduce((a, b) => Math.max(a, b), -Infinity);
  const first = months.reduce((a, b) => Math.min(a, b), Infinity);
  const span = months.length ? end - first + 1 : 0;
  const n = c.time === "all" || c.time === "custom" || !span ? 0 : Number(c.time);
  const start = n ? end - n + 1 : first;
  const keep = s.rows.filter((r) => (!c.filter || text(r[c.group]) === c.filter) &&
    (c.filters || []).every(f => !f.value || text(r[f.column]) === f.value));
  function period(a: number, b: number) {
    return keep.filter((r) => {
      const t = parseDay(r[c.date]);
      return t !== null && monthKey(t) >= a && monthKey(t) <= b;
    });
  }
  const from = parseDay(c.from), to = parseDay(c.to);
  const custom = c.time === "custom" && c.date >= 0;
  const inRange = (r: Row, low: number | null, high: number | null) => {
    const day = parseDay(r[c.date]);
    return day !== null && (low === null || day >= low) && (high === null || day <= high);
  };
  const rows = custom ? keep.filter(r => inRange(r, from, to)) : n ? period(start, end) : keep;
  const rangeDays = from !== null && to !== null ? to - from + 86400000 : 0;
  const earliest = s.rows.reduce((m, r) => Math.min(m, parseDay(r[c.date]) ?? Infinity), Infinity);
  const prior = custom ? (rangeDays > 0 && from! - rangeDays >= earliest ? keep.filter(r => inRange(r, from! - rangeDays, from! - 86400000)) : [])
    : n && start - n >= first ? period(start - n, start - 1) : [];
  function kpis(list: Row[]) {
    let total = 0,
      cost = 0,
      valid = 0,
      costValid = 0;
    const orders = new Set<Cell>();
    for (const row of list) {
      total += measure(row, c);
      if (c.value < 0 || numeric(row[c.value]) !== null) valid++;
      if (c.cost >= 0 && numeric(row[c.cost]) !== null) {
        cost += Number(numeric(row[c.cost]));
        costValid++;
      }
      if (c.order >= 0 && !empty(row[c.order])) orders.add(row[c.order]);
    }
    const count = c.order >= 0 ? orders.size : list.length;
    return {
      total,
      cost,
      profit: total - cost,
      count,
      avg:
        c.order >= 0 ? (count ? total / count : 0) : valid ? total / valid : 0,
      valid,
      costValid,
    };
  }
  const stats = kpis(rows),
    was = kpis(prior);
  const groups = new Map<string, number>();
  rows.forEach((r) => {
    const g = c.group < 0 ? "All records" : text(r[c.group]);
    groups.set(g, (groups.get(g) ?? 0) + measure(r, c));
  });
  const ranking = Array.from(groups.entries()).sort((a, b) => b[1] - a[1]);
  const series: {
    label: string;
    full: string;
    total: number;
    profit: number;
    count: number;
    avg: number;
    cost: number;
  }[] = [];
  if (span) {
    const byMonth = new Map<number, Row[]>();
    rows.forEach((r) => {
      const t = parseDay(r[c.date]);
      if (t === null) return;
      const k = monthKey(t);
      if (!byMonth.has(k)) byMonth.set(k, []);
      byMonth.get(k)!.push(r);
    });
    for (const [k, list] of [...byMonth.entries()].sort(
      (a, b) => a[0] - b[0],
    )) {
      series.push({ label: MONTH[k % 12], full: timeLabel(k), ...kpis(list) });
    }
  } else {
    const size = Math.max(1, Math.ceil(rows.length / 12));
    for (let j = 0; j < rows.length; j += size)
      series.push({
        label: String(j + 1),
        full: "Rows " + (j + 1) + "–" + Math.min(j + size, rows.length),
        ...kpis(rows.slice(j, j + size)),
      });
  }
  const weekly = span && end - first < 4;
  const step = weekly ? 7 * 86400000 : 1;
  const week0 = Date.UTC(1970, 0, 5);
  const seriesMap = new Map<number, number>();
  if (span)
    for (const r of rows) {
      const t = parseDay(r[c.date]);
      if (t === null || (c.value >= 0 && numeric(r[c.value]) === null))
        continue;
      const key = weekly ? Math.floor((t - week0) / step) : monthKey(t);
      seriesMap.set(key, (seriesMap.get(key) ?? 0) + measure(r, c));
    }
  const sorted = [...seriesMap.keys()].sort((a, b) => a - b);
  const labelAt = (k: number) =>
    weekly ? stamp(week0 + k * step) : timeLabel(k);
  const history = sorted.map((i) => ({
    k: i,
    v: seriesMap.get(i)!,
    label: labelAt(i),
  }));
  return {
    rows,
    prior,
    stats,
    was,
    ranking,
    series,
    history,
    span,
    weekly,
    labelAt,
    first,
    end,
    start,
    n,
    periodTitle: custom ? `${c.from || "Start"} – ${c.to || "Latest"}` : span
      ? timeLabel(Math.max(first, start)) + " – " + timeLabel(end)
      : "All records",
  };
}
export type Analysis = ReturnType<typeof analyse>;

// Fit a trend to the calendar index of observed periods. Only prior points enter each backtest.
export function predict(a: Analysis, horizon: number, kind: string, options?: { excludeLatest?: boolean; gaps?: "skip" | "zero" }) {
  let points = a.history.slice(-36);
  const omittedLatest = !!options?.excludeLatest;
  if (omittedLatest) points = points.slice(0, -1);
  const originalGaps = points.length ? points[points.length - 1].k - points[0].k + 1 - points.length : 0;
  if (options?.gaps === "zero" && points.length) {
    const values = new Map(points.map(p => [p.k, p.v]));
    const first = Math.max(points[0].k, points[points.length - 1].k - 35);
    points = Array.from({ length: points[points.length - 1].k - first + 1 }, (_, i) => ({ k: first + i, v: values.get(first + i) ?? 0, label: a.labelAt(first + i) }));
  }
  if (points.length < 4) return null;
  const models = ["Linear trend", "Moving average", "Last value"];
  function model(p: typeof points, name: string, k: number) {
    const count = p.length,
      tail = p.slice(-3);
    const center = p.reduce((n, m) => n + m.k, 0) / count,
      avg = p.reduce((n, m) => n + m.v, 0) / count;
    const slope =
      p.reduce((n, m) => n + (m.k - center) * (m.v - avg), 0) /
      p.reduce((n, m) => n + (m.k - center) ** 2, 0);
    const guess =
      name === models[1]
        ? tail.reduce((n, m) => n + m.v, 0) / tail.length
        : name === models[2]
          ? p[count - 1].v
          : avg + slope * (k - center);
    return p.every((x) => x.v >= 0) ? Math.max(0, guess) : guess;
  }
  const reserved = points.length >= 21 ? 6 : 0;
  const selectionPoints = reserved ? points.slice(0, -reserved) : points;
  const tests = Math.min(6, Math.max(1, Math.floor(selectionPoints.length / 3)));
  const compare = models
    .map((name) => {
      const errors = selectionPoints
        .slice(-tests)
        .map((item, j) =>
          Math.abs(
            item.v -
              model(selectionPoints.slice(0, selectionPoints.length - tests + j), name, item.k),
          ),
        );
      return { name, mae: errors.reduce((n, d) => n + d, 0) / tests };
    })
    .sort((u, v) => u.mae - v.mae);
  const chosen = compare.find((m) => m.name === kind) ?? compare[0];
  const backtest = selectionPoints.slice(-tests).map((item, j) => {
    const estimate = model(selectionPoints.slice(0, selectionPoints.length - tests + j), chosen.name, item.k);
    return { label: item.label, actual: item.v, estimate, error: estimate - item.v };
  });
  // A bounded empirical one-step range, displayed only after held-out validation.
  // This is an observed error range, not a promised statistical confidence level.
  const residuals = points.slice(6).map((item, i) => Math.abs(item.v - model(points.slice(0, i + 6), chosen.name, item.k)));
  const calibration = residuals.slice(0, -6).sort((x, y) => x - y), validation = residuals.slice(-6);
  const radius = calibration[Math.min(calibration.length - 1, Math.ceil((calibration.length + 1) * 0.9) - 1)];
  const coverage = validation.length ? validation.filter(e => e <= radius).length / validation.length : 0;
  const rangeReady = calibration.length >= 9 && validation.length === 6 && coverage >= 0.8 && originalGaps === 0;
  const future = Array.from({ length: horizon }, (_, idx) => {
    const k = points[points.length - 1].k + idx + 1;
    const v = model(points, chosen.name, k);
    return { label: a.labelAt(k), k, v, lower: idx === 0 && rangeReady ? (points.every(p => p.v >= 0) ? Math.max(0, v - radius) : v - radius) : null,
      upper: idx === 0 && rangeReady ? v + radius : null };
  });
  return {
    future,
    points,
    compare,
    chosen,
    backtest,
    tests,
    reserved,
    gaps: originalGaps,
    omittedLatest,
    gapPolicy: options?.gaps || "skip",
    rangeValidation: { available: rangeReady, calibration: calibration.length, heldOut: validation.length, coverage },
  };
}

export function clean(
  s: Sheet,
  trim: boolean,
  dedupe: boolean,
  missing: string,
): Sheet {
  const seen = new Set<string>();
  let rows = s.rows.map((r) =>
    r.map((v) => (trim && typeof v === "string" ? v.trim() || null : v)),
  );
  if (dedupe)
    rows = rows.filter((r) => {
      const k = JSON.stringify(r);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  if (missing === "drop") rows = rows.filter((r) => !r.some(empty));
  if (missing === "median" || missing === "fill") {
    const fills = s.headers.map((_, i) => {
      if (s.formats?.[i]?.type === "date") return null;
      if (s.formats?.[i]?.type === "text") return missing === "fill" ? "Unknown" : null;
      const nums = rows
        .map((r) => r[i])
        .filter((v) => !empty(v))
        .map(numeric);
      if (isCode(s.headers[i]) || rows.some((r) => parseDay(r[i]) !== null))
        return null;
      if (!nums.length || nums.some((v) => v === null))
        return missing === "fill" ? "Unknown" : null;
      const sorted = (nums as number[]).sort((a, b) => a - b),
        mid = Math.floor(sorted.length / 2);
      return sorted.length % 2
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
    });
    rows = rows.map((r) => r.map((v, i) => (empty(v) ? fills[i] : v)));
  }
  return { ...s, rows, name: s.name + " (cleaned)" };
}

export function toCSV(s: Sheet, rows = s.rows) {
  const escape = (v: Cell) => {
    const str = v == null ? "" : String(v);
    return (
      '"' +
      (typeof v === "string" && /^\s*[=+\-@\t\r]/.test(str) ? "'" : "") +
      str.replace(/"/g, '""') +
      '"'
    );
  };
  return (
    "\uFEFF" +
    [s.headers, ...rows].map((r) => r.map(escape).join(",")).join("\r\n")
  );
}
