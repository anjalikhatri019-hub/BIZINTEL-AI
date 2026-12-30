"use client";
import { useEffect, useRef, useState, useMemo, type ReactNode } from "react";
import {
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Check,
  ChevronDown,
  ChartLine,
  Table2,
  Sparkles,
  Send,
  ScanSearch,
  Layers,
  Download,
  ListFilter,
} from "lucide-react";
import {
  type Sheet,
  type Config,
  type Row,
  type Analysis,
  fmt,
  empty,
  numeric,
  measure,
  money,
  metricName,
  predict,
  profile,
  text,
  clean,
} from "../lib/analytics";
import { exportCSV } from "../lib/files";
import { displayCell } from "../lib/studio";
import { Trend, Legend } from "./visuals";
export type P = ReturnType<typeof profile>;
export type Base = { a: Analysis; s: Sheet; c: Config; p: P };
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = el.current!;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  return (
    <dialog
      ref={el}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === el.current) close();
      }}
    >
      <div className="modalwrap">
        <div className="modalhead">
          <h2>{title}</h2>
          <button className="iconbtn" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Selector({
  label,
  value,
  set,
  choices,
  hide = false,
  icon,
}: {
  label: string;
  value: string | number;
  set: (v: string) => void;
  choices: [string | number, string][];
  hide?: boolean;
  icon?: ReactNode;
}) {
  return (
    <label className={"field" + (hide ? " srlabel" : "")}>
      {!hide && <span>{label}</span>}
      <div className={"selectbox" + (icon ? " hasicon" : "")}>
        {icon}
        <select
          aria-label={label}
          value={value}
          onChange={(e) => set(e.target.value)}
        >
          {choices.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown className="chev" size={16} />
      </div>
    </label>
  );
}
export function Mapping({
  c,
  p,
  apply,
  onChange,
}: {
  c: Config;
  p: P;
  apply: (c: Config) => void;
  onChange?: (c: Config) => void;
}) {
  const [cfg, setState] = useState(c);
  const set = (value: Config) => { setState(value); onChange?.(value); };
  const cols = p.fields.map((f) => [f.i, f.name] as [number, string]);
  const numberCols = cols.filter(
    ([i]) =>
      p.fields[i].type === "Number" ||
      (p.fields[i].type === "Identifier" && p.fields[i].count > 0),
  );
  return (
    <div className="flow">
      <p>
        Choose how this table should be measured. The currency symbol changes
        the display and does not convert values.
      </p>
      <div className="fieldgrid">
        <Selector
          label="Main measure"
          value={cfg.value}
          set={(v) =>
            set({
              ...cfg,
              value: +v,
              unit: +v === -1 ? "" : cfg.unit,
              cost: +v !== cfg.value ? -1 : cfg.cost,
            })
          }
          choices={[[-1, "Row count"], ...numberCols]}
        />
        <Selector
          label="Currency"
          value={cfg.unit}
          set={(unit) => set({ ...cfg, unit: cfg.value < 0 ? "" : unit })}
          choices={[
            ["", "No currency"],
            ["₹", "₹ INR"],
            ["$", "$ USD"],
            ["€", "€ EUR"],
            ["£", "£ GBP"],
          ]}
        />
        <Selector
          label="Total cost per row"
          value={cfg.cost}
          set={(v) => set({ ...cfg, cost: +v })}
          choices={[
            [-1, "None"],
            ...numberCols.filter(([i]) => i !== cfg.value && cfg.value >= 0),
          ]}
        />
        <Selector
          label="Order ID"
          value={cfg.order}
          set={(v) => set({ ...cfg, order: +v })}
          choices={[[-1, "Count rows"], ...cols]}
        />
        <Selector
          label="Date"
          value={cfg.date}
          set={(v) => set({ ...cfg, date: +v, time: "all" })}
          choices={[
            [-1, "None"],
            ...cols.filter(([i]) => p.fields[i].type === "Date"),
          ]}
        />
        <Selector
          label="Group by"
          value={cfg.group}
          set={(v) => set({ ...cfg, group: +v, filter: "" })}
          choices={[[-1, "No grouping"], ...cols]}
        />
      </div>
      <p className="sub">
        Dates use year-month-day or day-month-year. Use a cost column only when
        the main measure is revenue and cost uses the same units.
      </p>
      <button className="btn primary" onClick={() => apply(cfg)}>
        Apply settings
      </button>
    </div>
  );
}
export function Records({
  s,
  rows,
  p,
  preview = false,
}: {
  s: Sheet;
  rows: Row[];
  p: P;
  preview?: boolean;
}) {
  const [q, setQ] = useState(""),
    [page, setPage] = useState(0),
    [mode, setMode] = useState("all"),
    [sort, setSort] = useState({ i: -1, dir: 1 });
  const list = useMemo(() => {
    const match = q.trim().toLowerCase();
    const filtered = rows.filter(
      (row, i) =>
        (mode === "all" ||
          (mode === "missing" && row.some(empty)) ||
          (mode === "duplicates" && p.dupes.has(i))) &&
        (!match || row.some((v) => text(v).toLowerCase().includes(match))),
    );
    if (sort.i >= 0)
      filtered.sort((a, b) => {
        const x = a[sort.i],
          y = b[sort.i];
        if (p.fields[sort.i].type === "Number")
          return (
            ((numeric(x) ?? -Infinity) - (numeric(y) ?? -Infinity)) * sort.dir
          );
        return (
          String(x ?? "").localeCompare(String(y ?? ""), "en", {
            numeric: true,
          }) * sort.dir
        );
      });
    return filtered;
  }, [rows, p, q, sort, mode]);
  const size = preview ? 5 : 12,
    pages = Math.max(1, Math.ceil(list.length / size)),
    idx = Math.min(page, pages - 1);
  return (
    <section className="panel block tablebox">
      <div className="between wrap">
        <h3>
          {preview ? "Data preview" : "Records"}{" "}
          <small>{fmt(list.length)} rows</small>
        </h3>
        <div className="actions wrap">
          {!preview && (
            <Selector
              label="Quality filter"
              icon={<ListFilter />}
              hide
              value={mode}
              set={(v) => {
                setMode(v);
                setPage(0);
              }}
              choices={[
                ["all", "All rows"],
                ["missing", "Missing values"],
                ["duplicates", "Repeated rows"],
              ]}
            />
          )}
          <label className="search">
            <Search size={17} />
            <input
              placeholder="Search rows"
              aria-label="Search rows"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
          </label>
        </div>
      </div>
      <div className="gridtable" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {s.headers.map((h, i) => (
                <th key={i}>
                  <button
                    onClick={() =>
                      setSort({ i, dir: i === sort.i ? -sort.dir : 1 })
                    }
                  >
                    {h}
                    {i === sort.i ? (sort.dir > 0 ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(idx * size, idx * size + size).map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j} title={text(v)}>
                    {empty(v) ? (
                      <em>Missing</em>
                    ) : displayCell(v, s.formats?.[j])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="empty">No matching records.</p>}
      <div className="pager">
        <span>
          Page {idx + 1} of {pages}
        </span>
        <button
          aria-label="Previous page"
          className="iconbtn"
          disabled={!idx}
          onClick={() => setPage(idx - 1)}
        >
          <ChevronLeft />
        </button>
        <button
          className="iconbtn"
          aria-label="Next page"
          disabled={idx + 1 >= pages}
          onClick={() => setPage(idx + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </section>
  );
}

export function DataStudio({
  s,
  p,
  onClean,
  undo,
}: {
  s: Sheet;
  p: P;
  onClean: (copy: Sheet) => void;
  undo?: () => void;
}) {
  const [trim, setTrim] = useState(true),
    [dedupe, setDedupe] = useState(true),
    [fill, setFill] = useState("keep"),
    [tab, setTab] = useState("Records");
  const copy = useMemo(
    () => clean(s, trim, dedupe, fill),
    [s, trim, dedupe, fill],
  );
  const result = useMemo(() => profile(copy), [copy]);
  const changed =
    copy.rows.length !== s.rows.length ||
    copy.rows.some((r, i) => r.some((v, j) => v !== s.rows[i][j]));
  return (
    <>
      <div className="overviewstats panel">
        {[
          [s.rows.length, "Rows"],
          [s.headers.length, "Columns"],
          [p.missing, "Missing cells"],
          [p.dupes.size, "Duplicate rows"],
        ].map(([v, k]) => (
          <div key={k}>
            <span>{k}</span>
            <b>{fmt(+v)}</b>
          </div>
        ))}
      </div>
      <section className="panel block cleanarea">
        <div>
          <h3>
            <Sparkles size={19} /> Clean your data
          </h3>
          <p>Work on a copy. The original file stays unchanged.</p>
        </div>
        <div className="cleanfields">
          <label>
            <input
              type="checkbox"
              checked={trim}
              onChange={(e) => setTrim(e.target.checked)}
            />{" "}
            Trim extra spaces
          </label>
          <label>
            <input
              type="checkbox"
              checked={dedupe}
              onChange={(e) => setDedupe(e.target.checked)}
            />{" "}
            Remove exact duplicates
          </label>
          <Selector
            label="Missing values"
            hide
            value={fill}
            set={setFill}
            choices={[
              ["keep", "Keep blanks"],
              ["drop", "Remove incomplete rows"],
              ["median", "Median for numbers"],
              ["fill", "Median or “Unknown”"],
            ]}
          />
        </div>
        <div className="between wrap">
          <p className="sub">
            Preview after cleaning · {fmt(copy.rows.length)} rows ·{" "}
            {fmt(result.missing)} missing · {fmt(result.dupes.size)} repeated
          </p>
          <div className="actions">
            {undo && (
              <button className="btn" onClick={undo}>
                Undo
              </button>
            )}
            <button
              className="btn primary"
              disabled={!changed || !copy.rows.length}
              onClick={() => onClean(copy)}
            >
              Apply to copy
            </button>
          </div>
        </div>
        {!copy.rows.length && (
          <p className="warning">
            These choices remove all rows. Keep or fill blank values instead.
          </p>
        )}
      </section>
      <div className="segments">
        {["Records", "Column profile"].map((m, i) => (
          <button
            className={tab === m ? "selected" : ""}
            onClick={() => setTab(m)}
            key={m}
          >
            {i ? <ScanSearch /> : <Table2 />}
            {m}
          </button>
        ))}
      </div>
      {tab === "Records" ? (
        <Records s={s} p={p} rows={s.rows} />
      ) : (
        <section className="panel block">
          <h3>Column profile</h3>
          <div className="gridtable">
            <table>
              <thead>
                <tr>
                  {[
                    "Column",
                    "Type",
                    "Unique",
                    "Missing",
                    "Minimum",
                    "Average",
                    "Maximum",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.fields.map((f) => (
                  <tr key={f.i}>
                    <td>{f.name}</td>
                    <td>{f.type}</td>
                    <td>{fmt(f.unique)}</td>
                    <td>{f.blanks}</td>
                    {[f.min, f.mean, f.max].map((x, i) => (
                      <td key={i}>{f.type === "Number" ? fmt(x, 4) : "—"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub">
            Distinct values and averages exclude blanks. A duplicate is a row
            identical to an earlier record.
          </p>
        </section>
      )}
    </>
  );
}

export { Forecast } from "./forecast-explorer";

export function facts({ s, c, a, p }: Base) {
  const metric = metricName(s, c),
    m = (x: number) => money(x, c.unit),
    top = a.ranking[0],
    projection = predict(a, 1, c.forecast?.model || "Auto", c.forecast);
  const range =
    a.series.length > 1 && a.span
      ? [...a.series].sort((a, b) => b.total - a.total)
      : [];
  const topText =
    top && c.group !== -1
      ? top[0] +
        " leads by " +
        s.headers[c.group].toLowerCase() +
        " with " +
        m(top[1]) +
        (a.stats.total > 0 && a.ranking.every((g) => g[1] >= 0)
          ? " (" + fmt((top[1] / a.stats.total) * 100, 1) + "% of the total)."
          : ".")
      : "Choose a grouping column to compare segments.";
  const quality =
    "Across the full file there " +
    (p.missing === 1
      ? "is 1 missing cell"
      : "are " + p.missing + " missing cells") +
    " and " +
    p.dupes.size +
    " repeated row" +
    (p.dupes.size === 1 ? "" : "s") +
    ". " +
    (p.missing || p.dupes.size
      ? "Review these in Data Studio before using the totals."
      : "All rows are distinct and complete.");
  let driver = "";
  if (a.prior.length && c.group >= 0 && a.stats.total !== a.was.total) {
    const changes = new Map(a.ranking);
    for (const r of a.prior) {
      const group = text(r[c.group]);
      changes.set(group, (changes.get(group) ?? 0) - measure(r, c));
    }
    const dir = Math.sign(a.stats.total - a.was.total);
    const lead = [...changes].sort((x, y) => dir * (y[1] - x[1]))[0];
    if (lead)
      driver =
        lead[0] +
        " had the largest " +
        (dir > 0 ? "increase" : "decrease") +
        " at " +
        m(Math.abs(lead[1])) +
        " compared with the previous " +
        (c.time === "custom" ? "equal-length date range." : c.time + " months.");
  }
  const best = range.length
    ? range[0].full +
      " had the highest " +
      metric.toLowerCase() +
      " at " +
      m(range[0].total) +
      ". Compare its results with " +
      range.at(-1)!.full +
      "."
    : "Choose a date column to compare periods.";
  const forecast = projection
    ? projection.chosen.name +
      " projects " +
      m(projection.future[0].v) +
      " for " +
      projection.future[0].label +
      ". Average test error was " +
      m(projection.chosen.mae) +
      "."
    : "Add at least four observed periods to generate an estimate.";
  const total =
    "The selected " +
    fmt(a.rows.length) +
    " records total " +
    m(a.stats.total) +
    " in " +
    metric.toLowerCase() +
    ".";
  const profit =
    c.cost >= 0
      ? "Gross profit is " +
        m(a.stats.profit) +
        " after " +
        m(a.stats.cost) +
        " in costs." +
        (a.stats.total > 0
          ? " Gross margin is " +
            fmt((100 * a.stats.profit) / a.stats.total, 1) +
            "%."
          : "")
      : "Choose a cost column in settings to calculate gross profit.";
  return { quality, topText, best, forecast, total, profit, driver };
}
export function Insights(props: Base) {
  const info = facts(props);
  return (
    <section className="panel block insights">
      <h3>
        <Sparkles size={20} /> Business insights
      </h3>
      <div>
        {[
          [Layers, "Leading group", info.topText],
          [
            ChartLine,
            info.driver ? "Biggest change" : "Peak month",
            info.driver || info.best,
          ],
          [ScanSearch, "Data quality", info.quality],
        ].map(([I, label, desc]) => {
          const Icon = I as typeof Layers;
          return (
            <div key={String(label)}>
              <Icon size={18} />
              <b>{String(label)}</b>
              <p>{String(desc)}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
export function Assistant(props: Base) {
  const { s, c, a } = props,
    info = facts(props);
  const [log, setLog] = useState<[string, string][]>([]),
    [q, setQ] = useState("");
  function ask(v: string) {
    if (!v.trim()) return;
    const query = v.toLowerCase();
    const field = s.headers.findIndex(
      (h) => h.length >= 3 && query.includes(h.toLowerCase()),
    );
    let answer = "";
    if (!a.rows.length) answer = "The current filters match no rows.";
    else if (/duplicate|blank|missing|quality|clean/.test(query))
      answer = info.quality;
    else if (/forecast|next|predict|future/.test(query)) answer = info.forecast;
    else if (/change|grow|driver|decline|why/.test(query))
      answer =
        info.driver ||
        "Use a grouping column and a date range with a full prior period to compare changes.";
    else if (/profit|margin|cost/.test(query)) answer = info.profit;
    else if (/best month|peak|highest month|month.*highest|trend/.test(query))
      answer = info.best;
    else if (/top|lead|best|highest|most|breakdown/.test(query)) {
      const idx =
        field >= 0
          ? field
          : s.headers.findIndex(
              (h) =>
                /city|product|category|region/.test(h.toLowerCase()) &&
                query.includes(h.toLowerCase()),
            );
      if (idx >= 0 && idx !== c.value) {
        const by = new Map<string, number>();
        for (const row of a.rows)
          by.set(
            text(row[idx]),
            (by.get(text(row[idx])) ?? 0) + measure(row, c),
          );
        answer =
          "Top " +
          s.headers[idx].toLowerCase() +
          " values by " +
          metricName(s, c).toLowerCase() +
          ": " +
          [...by.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([n, v]) => n + " (" + money(v, c.unit) + ")")
            .join(", ") +
          ".";
      } else answer = info.topText;
    } else if (/avg|average|mean/.test(query))
      answer =
        "The average per " +
        (c.order >= 0 ? "order" : "record") +
        " is " +
        money(a.stats.avg, c.unit) +
        ".";
    else if (/count|how many|rows|orders/.test(query))
      answer =
        fmt(a.rows.length) +
        " rows are in view." +
        (c.order >= 0
          ? " There are " + fmt(a.stats.count) + " unique orders."
          : "");
    else if (/sale|revenue|total|summary|overview/.test(query))
      answer = info.total + " " + info.topText;
    else
      answer =
        "I can calculate totals, profit, top groups, data quality and forecasts. Try “Top " +
        (s.headers[c.group] || "groups") +
        "” or “What is the total?”";
    setLog((l) => [[v, answer] as [string, string], ...l].slice(0, 10));
    setQ("");
  }
  return (
    <div className="flow">
      <p>
        Ask about <b>{s.name}</b>. Answers use built-in calculations on your
        current selection.
      </p>
      <div className="suggestions">
        {[
          "Summarise the total",
          ...(info.driver ? ["What drove the change?"] : []),
          "Top " + (s.headers[c.group] || "groups"),
          "Check data quality",
          ...(a.history.length >= 4 ? ["Forecast next period"] : []),
          ...(c.cost >= 0 ? ["Gross margin"] : []),
        ].map((x) => (
          <button key={x} onClick={() => ask(x)}>
            {x}
          </button>
        ))}
      </div>
      <form
        className="query"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <input
          aria-label="Ask about this dataset"
          placeholder="Which month had the highest sales?"
          maxLength={240}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          className="btn primary"
          disabled={!q.trim()}
          aria-label="Send question"
        >
          <Send size={18} />
        </button>
      </form>
      <div aria-live="polite">
        {log.map(([prompt, result], i) => (
          <div className="answer" key={i}>
            <b>{prompt}</b>
            <p>{result}</p>
            <details><summary>Supporting data and calculation</summary><p>{s.name} · {a.periodTitle} · {fmt(a.rows.length)} selected rows.</p><p>Measure: {s.headers[c.value] || "Row count"}. Total: {money(a.stats.total, c.unit)}. {c.filter ? `Group: ${c.filter}.` : ""} {(c.filters || []).map(f => `${s.headers[f.column]} = ${f.value}`).join("; ")}</p><p>Totals sum the selected measure. Gross profit subtracts total cost per row. Quality checks cover the full active table. Missing values and incomplete periods need review.</p></details>
          </div>
        ))}
      </div>
    </div>
  );
}
