"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  CloudUpload,
  Link2,
  LockKeyhole,
  RefreshCw,
  Unplug,
  ScanText,
  LoaderCircle,
} from "lucide-react";
import { type Sheet, fmt, numeric, parseDay, stamp } from "../lib/analytics";
import { localBuild } from "../lib/files";
import { cloudBuild } from "../lib/deployment";
import { invoiceFields } from "../lib/scan";
import { device, readLink, type Link } from "../lib/device";
import { Selector } from "./panels";

export type PairProps = { pair: string; pairWith: (key: string) => void };
export function Pair({ pair, pairWith }: PairProps) {
  const [value, set] = useState(""),
    [error, show] = useState(""),
    [wait, busy] = useState(false);
  if (localBuild)
    return (
      <p className="sub">
        <LockKeyhole size={14} /> Connected to this computer
      </p>
    );
  if (pair)
    return (
      <div className="between wrap paired">
        <span>
          <Check size={16} /> Windows app paired
        </span>
        <button onClick={() => pairWith("")}>
          <Unplug size={15} /> Disconnect
        </button>
      </div>
    );
  return (
    <div className="flow paired">
      <h3>
        <Link2 size={18} />
        Pair your Windows app
      </h3>
      <p>
        Open Start-BIZINTEL.cmd on this computer. Enter the pairing code shown
        in that window. If your browser asks for local network access, allow it
        for this site.
      </p>
      <label className="field">
        Pairing code
        <input
          autoComplete="off"
          type="password"
          value={value}
          placeholder="Port and code from the launcher"
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button
        type="button"
        disabled={!value.trim() || wait}
        className="btn"
        onClick={async () => {
          show("");
          busy(true);
          try {
            const d = await device(value, "ping");
            if (d.device !== "BIZINTEL AI")
              throw Error("The launcher could not be verified.");
            pairWith(value.trim());
            set("");
          } catch (e) {
            show((e as Error).message);
          } finally {
            busy(false);
          }
        }}
      >
        {wait ? "Connecting…" : "Pair this tab"}
      </button>
      {!!error && <p className="warning">{error}</p>}
      <p className="sub">
        The code stays in this tab. You can also open the local dashboard
        directly without pairing.
      </p>
    </div>
  );
}
const localDay = (d: Date) =>
  stamp(d.getTime() - d.getTimezoneOffset() * 60000);
export function Connect({
  initial,
  pair,
  pairWith,
  load,
  choose,
}: PairProps & {
  initial: "tally" | "marg";
  load: (s: Sheet, connection: Link) => void;
  choose: () => void;
}) {
  const [src, setSrc] = useState(initial),
    [kind, setKind] = useState("Sales"),
    [plan, setPlan] = useState("MargEDE"),
    [host, setHost] = useState("gateway");
  const [err, error] = useState(""),
    [wait, busy] = useState(false),
    [ready, setReady] = useState<{ link: Link; sheets: Sheet[] }>();
  const [idx, select] = useState(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const local = localBuild || !!pair;
  const now = new Date(),
    tally = src === "tally";
  const target = ready?.sheets[idx];
  async function preview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (wait) return;
    const data = new FormData(e.currentTarget);
    const field = (k: string) => String(data.get(k) || "").trim();
    const link: Link = tally
      ? {
          kind: "tally",
          params: {
            company: field("company"),
            port: Number(field("port")),
            kind,
            from: field("from"),
            to: field("to"),
          },
        }
      : {
          kind: "marg",
          params: {
            service: plan,
            code: field("code"),
            host,
            ...(plan === "MargMST2017" ? { margID: field("margID") } : {}),
          },
        };
    abort.current = new AbortController();
    busy(true);
    error("");
    try {
      const sheets = await readLink(pair, link, abort.current.signal);
      select(0);
      setReady({ link, sheets });
    } catch (e) {
      error((e as Error).message);
    } finally {
      busy(false);
    }
  }
  if (cloudBuild) return <div className="flow"><h3>Bring your business exports</h3><p>Export a register from Tally or Marg as Excel, CSV or XML, then upload it here. Direct connections to software on your computer are available in the Windows edition.</p><button className="btn primary" onClick={choose}><CloudUpload /> Choose a file</button></div>;
  return (
    <div className="flow connect">
      <div className="segments">
        {(["tally", "marg"] as const).map((x) => (
          <button
            className={x === src ? "selected" : ""}
            key={x}
            disabled={wait}
            onClick={() => {
              setSrc(x);
              setReady(undefined);
              error("");
            }}
          >
            {x === "tally" ? "TallyPrime" : "Marg ERP"}
          </button>
        ))}
      </div>
      <p>
        {tally
          ? "Read a Day Book from Tally running on this PC. Load your company and enable Tally as an HTTP server."
          : "Read data using your activated Marg API plan. The Windows app sends your code to the chosen Marg gateway. Marg may charge for access."}
      </p>
      <Pair
        pair={pair}
        pairWith={(v) => {
          pairWith(v);
          setReady(undefined);
          error("");
        }}
      />
      {local &&
        (!ready ? (
          <form className="flow" onSubmit={preview} key={src}>
            {tally ? (
              <>
                <label className="field">
                  Company name
                  <input
                    name="company"
                    maxLength={150}
                    placeholder="Current company in Tally"
                  />
                </label>
                <div className="fieldgrid">
                  <Selector
                    label="Register"
                    set={setKind}
                    value={kind}
                    choices={[
                      "Sales",
                      "Purchase",
                      "Receipt",
                      "Payment",
                      "Credit Note",
                      "Debit Note",
                      "All",
                    ].map((x) => [x, x === "All" ? "All vouchers" : x])}
                  />
                  <label className="field">
                    HTTP port
                    <input
                      type="number"
                      name="port"
                      required
                      min="1024"
                      max="65535"
                      defaultValue="9000"
                    />
                  </label>
                  <label className="field">
                    From
                    <input
                      type="date"
                      name="from"
                      defaultValue={localDay(
                        new Date(now.getFullYear(), now.getMonth(), 1),
                      )}
                      required
                    />
                  </label>
                  <label className="field">
                    To
                    <input
                      type="date"
                      name="to"
                      defaultValue={localDay(now)}
                      required
                    />
                  </label>
                </div>
                <p className="sub">
                  Use the exact company name if several are open. All vouchers
                  includes custom voucher types. Select up to one year.
                </p>
              </>
            ) : (
              <>
                <Selector
                  label="API plan"
                  value={plan}
                  set={setPlan}
                  choices={[
                    ["MargEDE", "Corporate · reports & transactions"],
                    ["MargMST2017", "Mobile · master records"],
                  ]}
                />
                <Selector
                  label="Gateway from your Marg agreement"
                  value={host}
                  set={setHost}
                  choices={[
                    ["gateway", "wservices.margcompusoft.com"],
                    ["corporate", "corporate.margerp.com"],
                  ]}
                />
                <label className="field">
                  Company code
                  <input
                    type="password"
                    name="code"
                    required
                    maxLength={128}
                    autoComplete="off"
                    placeholder="Code issued by Marg"
                  />
                </label>
                {plan === "MargMST2017" && (
                  <label className="field">
                    Marg ID
                    <input
                      name="margID"
                      required
                      pattern="[0-9]{1,16}"
                      autoComplete="off"
                      placeholder="e-Business ID"
                    />
                  </label>
                )}
                <p className="sub">
                  Fetches the tables in your API response. You can choose one to
                  analyze. Your code stays in memory only for this connection.
                </p>
              </>
            )}
            {wait ? (
              <button
                type="button"
                className="btn"
                onClick={() => abort.current?.abort()}
              >
                <LoaderCircle className="spin" />
                Cancel request
              </button>
            ) : (
              <button className="btn primary">
                <Link2 />
                Read and preview
              </button>
            )}
          </form>
        ) : (
          target && (
            <div className="flow">
              <Selector
                label="Select a table"
                value={idx}
                set={(v) => select(+v)}
                choices={ready.sheets.map((x, i) => [
                  i,
                  x.name + " · " + fmt(x.rows.length) + " rows",
                ])}
              />
              <p className="sub">{target.note}</p>
              <div className="gridtable peek">
                <table>
                  <thead>
                    <tr>
                      {target.headers.map((h, j) => (
                        <th key={j}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {target.rows.slice(0, 3).map((r, i) => (
                      <tr key={i}>
                        {r.map((x, j) => (
                          <td key={j}>{String(x ?? "—")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="between wrap">
                <button className="btn" onClick={() => setReady(undefined)}>
                  Back
                </button>
                <button
                  className="btn primary"
                  onClick={() => {
                    const link = ready.link;
                    load(
                      target,
                      tally
                        ? link
                        : {
                            ...link,
                            params: {
                              ...link.params,
                              table: target.name.replace(/^Marg · /, ""),
                            },
                          },
                    );
                  }}
                >
                  Open dashboard
                </button>
              </div>
            </div>
          )
        ))}
      {err && (
        <p className="warning" role="alert">
          {err}
        </p>
      )}
      <button className="how" onClick={choose}>
        <CloudUpload size={17} /> Use a file export instead
      </button>
    </div>
  );
}

export function Sync({
  link,
  refresh,
  disconnect,
  pair,
  synced,
}: {
  synced?: number;
  link: Link;
  refresh: (s: Sheet) => void;
  disconnect: () => void;
  pair: string;
}) {
  const [delay, setDelay] = useState("0"),
    [at, stampAt] = useState(() => new Date(synced || Date.now())),
    [wait, setWait] = useState(false),
    [err, show] = useState("");
  const current = useRef<AbortController | null>(null);
  const render = useRef(refresh);
  useEffect(() => {
    render.current = refresh;
  });
  useEffect(() => () => current.current?.abort(), []);
  async function sync() {
    if (current.current) return;
    const ctrl = new AbortController();
    current.current = ctrl;
    show("");
    setWait(true);
    try {
      const [sheet] = await readLink(pair, link, ctrl.signal);
      if (!ctrl.signal.aborted) {
        render.current(sheet);
        stampAt(new Date());
      }
    } catch (e) {
      if (!ctrl.signal.aborted) {
        show((e as Error).message + " The previous snapshot is still shown.");
        setDelay("0");
      }
    } finally {
      current.current = null;
      setWait(false);
    }
  }
  useEffect(() => {
    if (!+delay) return;
    const t = setInterval(
      () => {
        if (document.visibilityState === "visible") void sync();
      },
      Number(delay) * 60000,
    );
    return () => clearInterval(t);
  }, [delay, pair, link]);
  return (
    <div className="flow syncbar">
      <div className="between wrap">
        <div>
          <b>{link.kind === "tally" ? "TallyPrime" : "Marg ERP"}</b> · Read at{" "}
          {at.toLocaleTimeString()}
        </div>
        <div className="actions wrap">
          <Selector
            label="Refresh frequency"
            hide
            value={delay}
            set={setDelay}
            choices={[
              ["0", "Manual refresh"],
              ["5", "Every 5 min"],
              ["15", "Every 15 min"],
              ["30", "Every 30 min"],
            ]}
          />
          <button className="btn" disabled={wait} onClick={sync}>
            <RefreshCw className={wait ? "spin" : ""} />
            Refresh
          </button>
          <button className="btn" onClick={disconnect}>
            Disconnect
          </button>
        </div>
      </div>
      {err && <p className="warning">{err}</p>}
      <p className="sub">
        Refresh replaces this view using the same request. Automatic refresh
        runs while this dashboard is visible. Saved reports stay unchanged.
      </p>
    </div>
  );
}

export function Review({
  s,
  load,
}: {
  s: Sheet;
  load: (sheet: Sheet) => void;
}) {
  const initial = invoiceFields(s);
  const [id, setId] = useState(initial.id),
    [date, setDate] = useState(initial.date),
    [total, setTotal] = useState(initial.amount),
    [unit, currency] = useState("INR");
  const [confirm, check] = useState(false);
  const n = numeric(total),
    day = parseDay(date);
  return (
    <div className="flow">
      <p>
        Confirm one invoice per document. Compare these values with the original
        before adding a row. All extracted lines stay available in the source
        table.
      </p>
      <div className="scantxt" tabIndex={0}>
        {s.rows.map((r, i) => (
          <div key={i}>
            <span>p. {r[0]}</span>
            {String(r[1])}
          </div>
        ))}
      </div>
      <div className="fieldgrid">
        <label className="field">
          Invoice number
          <input
            value={id}
            maxLength={100}
            onChange={(e) => setId(e.target.value)}
          />
        </label>
        <label className="field">
          Invoice date
          <input
            placeholder="DD/MM/YYYY"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className="field">
          Final amount
          <input
            inputMode="decimal"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </label>
        <Selector
          label="Currency"
          value={unit}
          set={currency}
          choices={["INR", "USD", "EUR", "GBP"].map((x) => [x, x])}
        />
      </div>
      {(day === null || n === null || !id.trim()) && (
        <p className="sub">
          Enter an invoice number, a date in DD/MM/YYYY or YYYY-MM-DD and the
          final amount.
        </p>
      )}
      <label className="sub">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => check(e.target.checked)}
        />{" "}
        I checked the fields against the original invoice.
      </label>
      <button
        className="btn primary"
        disabled={!confirm || !id.trim() || day === null || n === null}
        onClick={() =>
          load({
            name: "Reviewed · " + id,
            source: "Reviewed invoice",
            headers: ["Invoice ID", "Date", "Amount (" + unit + ")", "Source"],
            rows: [[id.trim(), stamp(day!), n, s.name]],
          })
        }
      >
        <ScanText />
        Open verified invoice
      </button>
    </div>
  );
}
