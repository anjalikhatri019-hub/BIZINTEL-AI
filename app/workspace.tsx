"use client";
import { useState, useEffect, useRef, useMemo, type FormEvent, type ReactNode } from "react";
import NextLink from "next/link";
import { flushSync } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import {
  Sparkles,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Database,
  FileSpreadsheet,
  FileText,
  FileCode2,
  CloudUpload,
  ChartNoAxesCombined,
  CalendarDays,
  SlidersHorizontal,
  Download,
  Bookmark,
  Trash2,
  Check,
  CirclePlay,
  CircleHelp,
  UserRound,
  Plus,
  X,
  Printer,
  LogOut,
  LoaderCircle,
  LockKeyhole,
  FolderOpen,
  Table2,
  CircleAlert,
  Info,
  FileUp,
} from "lucide-react";
import {
  type Sheet,
  type Meta,
  type Config,
  type Snapshot,
  analyse,
  initial,
  fmt,
  sample,
  profile,
  metricName,
} from "../lib/analytics";
import {
  api,
  localBuild,
  accept,
  parseFile,
  exportCSV,
  verify,
} from "../lib/files";
import { Wave, KPIs, Trend, Legend, Breakdown } from "./visuals";
import {
  Dialog,
  Selector,
  Mapping,
  Records,
  Insights,
  Forecast,
} from "./panels";

import { ImportFlow } from "./import-flow";
import { EmptyStudio, Studio, StudioGuide, type StudioHandle, type StudioTool } from "./data-studio";
import { WorkspaceControls } from "./workspace-controls";
import { Filters, ServiceStatus } from "./workspace-tools";
import { useAnalysis } from "../lib/use-analysis";
import { checkedConfig, exportExcel, exportPDF, printReport } from "../lib/reports";
import { Advisor } from "./advisor";
import { Connect, Sync, Review } from "./connect";
import type { Link } from "../lib/device";
import type { ScanOptions } from "../lib/scan";
import { cloudBuild, uploadMB, maxRows, maxCells } from "../lib/deployment";
import { Cable, ScanText } from "lucide-react";
const sections = ["Dashboard", "Data Studio", "Forecasts", "Reports"];
const workspacePaths = ["/dashboard/", "/data-studio/", "/forecasts/", "/reports/"];
const navigation = [
  ["Home", "/"], ["Data Studio", "/data-studio/"],
  ["Dashboard", "/dashboard/"], ["Forecasts", "/forecasts/"], ["Reports", "/reports/"],
];
const sources = [
  [
    "Tally",
    "Connect to the TallyPrime Day Book on your computer, or upload XML, Excel or CSV exports.",
  ],
  [
    "Marg",
    "Read a corporate or mobile API account through the Windows app, or import a register from Excel or CSV.",
  ],
  [
    "Excel",
    "Upload .xlsx or .xls workbooks. The first 12 worksheets open as separate datasets. Blank sheets are skipped.",
  ],
  ["CSV", "Use .csv or .tsv files with headings in the first row."],
  [
    "SQL",
    "Upload a SQLite database (.db, .sqlite, .sqlite3), or export query results as CSV. The reader looks at the first 10 tables by name. No connection credentials are required.",
  ],
  [
    "PDF",
    "Extract text and scan image-only pages. Up to 150 pages per file and 30 OCR pages. Choose English, Hindi or both.",
  ],
  [
    "JSON",
    "Use an array of objects or a document containing a list of records. Up to 12 lists can be imported.",
  ],
  ["XML", "Use repeated records with simple fields, including Tally vouchers."],
  [
    "Images",
    "Read printed text in JPG, PNG or WebP images. Review invoice details against the original before using them.",
  ],
];
function Format({ i }: { i: number }) {
  const Icon =
    i === 4
      ? Database
      : i === 5
        ? FileText
        : i > 5
          ? FileCode2
          : FileSpreadsheet;
  return i === 0 ? (
    <span className="tally">
      Tally<span>®</span>
    </span>
  ) : i === 1 ? (
    <span className="marg">marg</span>
  ) : i === 2 ? (
    <span className="excel">
      <b>X</b>
    </span>
  ) : i === 5 ? (
    <span className="pdf">
      <svg viewBox="0 0 32 32" width="29" height="29">
        <path
          d="M6 26C12 25 20 4 15 4C10 5 21 24 27 21C30 16 7 19 6 25Z"
          stroke="white"
          strokeWidth="1.7"
          fill="none"
        />
      </svg>
    </span>
  ) : (
    <Icon
      size={30}
      color={
        ["", "", "", "#56d0a3", "#68adff", "#ff7272", "#fbb854", "#b490ff"][i]
      }
    />
  );
}
type Session = {
  items: Meta[];
  user: { name: string; email: string } | null;
  signin?: string;
  signout?: string;
};
type Doc = Snapshot & { before?: Snapshot; history?: Snapshot[]; saved?: boolean; link?: Link; synced?: number; lastOpened?: string };
const sessionBlank: Session = { user: null, items: [] };
const start = (sheet: Sheet): Doc => ({ sheet, config: initial(sheet) });
const blankDoc = start({ name: "No dataset selected", headers: [], rows: [], source: "Empty workspace" });
const msg = (e: unknown) =>
  e instanceof Error ? e.message : "There was an unexpected error.";
const json = (obj: object) => ({
  method: "POST",
  body: JSON.stringify(obj),
  headers: { "Content-Type": "application/json" },
});
export default function Workspace({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const route = pathname === "/" ? "/" : pathname.replace(/\/$/, "") + "/";
  const home = route === "/";
  const tab = Math.max(0, workspacePaths.indexOf(route));
  const setTab = (index: number) => router.push(workspacePaths[index] || workspacePaths[0]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const studioRef = useRef<StudioHandle>(null);
  const [requestedTool, setRequestedTool] = useState<StudioTool>("clean");
  const [active, setActive] = useState(0),
    [modal, setModal] = useState("");
  const current = docs[active] || blankDoc;
  const { sheet: s, config: c, before } = current;
  const hasData = !!docs[active];
  const [session, setSession] = useState<Session>(sessionBlank);
  const [status, setStatus] = useState("loading"),
    [busy, setBusy] = useState(""),
    [notice, setNotice] = useState(""),
    [err, setErr] = useState("");
  const [drag, setDrag] = useState(false),
    [files, setFiles] = useState<File[]>([]),
    [pending, setPending] = useState<Meta>();
  const [kind, setKind] = useState("report"),
    [signup, setSignup] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    dash = useRef<HTMLElement>(null);
  const [pair, setPair] = useState("");
  const [lang, setLang] = useState<NonNullable<ScanOptions["lang"]>>("eng");
  const [force, setForce] = useState(false);
  const work = useRef<AbortController | null>(null);
  const link = current.link;
  const isDocument = s.headers[0] === "Page" && s.headers[1] === "Text";
  const hasDocument = files.some((f) =>
    /\.(pdf|jpe?g|png|webp)$/i.test(f.name),
  );
  function pairWith(next: string) {
    setPair(next);
    if (!next)
      setDocs((prev) => prev.map((doc) => ({ ...doc, link: undefined })));
  }
  const { a, p, calculating, error: analysisError } = useAnalysis(s, c);
  const base = { s, c, a, p };
  const metric = metricName(s, c);
  const user = session.user;
  const scroll = () =>
    setTimeout(
      () =>
        dash.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  const open = (key = "") => {
    if (!busy) {
      setErr("");
      setModal(key);
    }
  };
  const close = () => open();
  const nav = (x: number) => {
    setTab(x);
    close();
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  function update(doc: Doc) {
    setDocs((all) => all.map((d, i) => (i === active ? doc : d)));
  }
  const config = (config: Config) => update({ ...current, config, saved: false });
  function selectDoc(index: number) {
    setActive(index);
    setDocs(all => all.map((doc, i) => i === index ? { ...doc, lastOpened: new Date().toISOString() } : doc));
  }
  function changeSheet(sheet: Sheet, label: string) {
    const fields = profile(sheet).fields;
    const nextConfig = label === "dataset notes" ? { ...c } : { ...c, filter: "", filters: [] };
    if (c.date >= 0 && fields[c.date]?.type !== "Date") { nextConfig.date = -1; nextConfig.time = "all"; }
    for (const key of ["value", "cost"] as const) if (c[key] >= 0 && fields[c[key]]?.type !== "Number") nextConfig[key] = -1;
    const valueFormat = sheet.formats?.[c.value];
    if (valueFormat?.type === "currency") nextConfig.unit = ({ INR: "₹", USD: "$", EUR: "€", GBP: "£" } as Record<string, string>)[valueFormat.currency || "INR"] || "₹";
    else if (valueFormat?.type === "number" || nextConfig.value < 0) nextConfig.unit = "";
    update({ ...current, sheet, config: nextConfig, link: label === "dataset notes" ? current.link : undefined, history: [...(current.history || []), { sheet: s, config: c, label, at: new Date().toISOString() }].slice(-10), saved: false });
    setNotice(`${label === "cleaning" ? "Cleaned copy ready" : label === "dataset notes" ? "Dataset notes saved" : "Preparation changes applied"}. Undo is available in History.`);
  }
  function restoreVersion(index: number, undo = false) {
    const history = current.history || [], version = history[index];
    if (!version) return;
    update({ ...current, sheet: version.sheet, config: version.config, saved: false,
      history: undo ? history.slice(0, -1) : [...history, { sheet: s, config: c, label: "restoring an earlier version", at: new Date().toISOString() }].slice(-10) });
    setNotice(undo ? "Latest change undone." : "Earlier version restored. Your previous data remains in History.");
  }
  async function refresh() {
    try {
      setSession(await api("/api/vault"));
      setStatus("ok");
    } catch {
      setStatus("error");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4900);
    return () => clearTimeout(t);
  }, [notice]);
  const choose = () => {
    if (cloudBuild && !user) { setSignup(false); open("Sign in"); return; }
    flushSync(() => setModal(""));
    input.current?.click();
  };
  function selectFiles(list: FileList | null) {
    if (cloudBuild && !user) { setSignup(false); open("Sign in"); return; }
    if (list?.length) {
      setForce(false);
      setFiles([...list]);
      open("Import data");
    }
  }
  function activate(entries: Doc[]) {
    if (!entries.length) return;
    setDocs((all) => [...all, ...entries.map(entry => ({ ...entry, lastOpened: new Date().toISOString() }))]);
    setActive(docs.length);
    setTab(1);
    setModal("");
    scroll();
  }
  async function auth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy("Please wait");
    setErr("");
    try {
      await api("/api/" + (signup ? "signup" : "login"), json(fields));
      await refresh();
      setModal("");
      setNotice("Signed in. You can now save a report.");
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy("");
    }
  }
  async function logout() {
    if (
      !confirm(
        "Sign out and clear all open tables? Unsaved changes will be lost.",
      )
    )
      return;
    if (session.signout) {
      location.assign(session.signout);
      return;
    }
    try {
      await api("/api/logout", json({}));
      setActive(0);
      setPair("");
      setDocs([]);
      setSession(sessionBlank);
      nav(0);
    } catch (e) {
      setErr(msg(e));
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("title")).trim();
    if (!name) {
      setErr("Give your file a name.");
      return;
    }
    setBusy("Saving");
    setErr("");
    try {
      await api(
        "/api/vault",
        json({
          name,
          kind,
          sheet: s,
          config: kind === "report" ? c : initial(s),
        }),
      );
      await refresh();
      setModal("");
      update({ ...current, saved: true });
      setNotice("Saved in Reports");
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy("");
    }
  }
  async function retrieve(item: Meta) {
    setBusy("Opening");
    try {
      const payload = await api("/api/vault?id=" + item.id);
      activate([{ sheet: verify(payload.sheet), config: checkedConfig(payload.sheet, payload.config), saved: true }]);
      setNotice("Opened " + item.name);
    } catch (e) {
      setNotice(msg(e));
    } finally {
      setBusy("");
    }
  }
  async function remove() {
    setBusy("Deleting");
    try {
      await api("/api/vault?id=" + pending?.id, { method: "DELETE" });
      await refresh();
      setModal("");
      setNotice("Saved copy deleted");
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy("");
    }
  }
  const account = () => {
    setSignup(false);
    open(user ? "Your account" : "Sign in");
  };
  const saveAs = () => {
    if (!user) {
      account();
      return;
    }
    setKind("report");
    open("Save to reports");
  };
  const settings = () => open("Dashboard settings");
  const sheetPicker = (
    <Selector
      label="Current dataset"
      hide
      value={active}
      set={(v) => selectDoc(+v)}
      icon={<Database />}
      choices={docs.map((d, i) => [
        i,
        d.sheet.source === "Sample data" && i === 0
          ? "Sample data"
          : d.sheet.name,
      ])}
    />
  );
  const hasMissingDates = c.date >= 0 && !!p.fields[c.date]?.blanks;
  const goUpload = (
    <button className="btn primary" onClick={choose}>
      <CloudUpload />
      Upload data
    </button>
  );
  const how = (
    <button className="how" onClick={() => open("How it works")}>
      <CirclePlay size={20} />
      How it works
    </button>
  );
  const invalid = a.rows.length - a.stats.valid,
    uncosted = c.cost >= 0 ? a.rows.length - a.stats.costValid : 0;
  if (!home && !workspacePaths.includes(route)) return children;
  return (
    <>
      <input
        type="file"
        multiple
        hidden
        ref={input}
        accept={accept}
        onChange={(e) => {
          selectFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <header className="site-header">
        <div className="wrapmain bar">
          <div className="identity">
          <button className="profile-trigger" onClick={account}
            aria-label={user ? "Open user profile" : "Open profile and sign in"}
            title={user ? user.name : "Profile · Sign in"}>
            {user ? <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span> : <UserRound size={20} />}
          </button>
          <NextLink
            aria-label="Bizintel AI home"
            className="brand"
            href="/"
            onClick={close}
          >
            <img width="36" height="36" alt="" src="/favicon.svg" />
            BIZINTEL<span>AI</span>
          </NextLink>
          </div>
          <nav aria-label="Main navigation">
            {navigation.map(([label, href]) => (
              <NextLink
                key={href}
                href={href}
                aria-current={href === route ? "page" : undefined}
                className={href === route ? "current" : ""}
                onClick={close}
              >
                {label}
              </NextLink>
            ))}
          </nav>
          <div className="actions headbuttons">
            <button className="btn ask" onClick={() => open("Ask Bizintel")}>
              <Sparkles />
              Ask Bizintel
            </button>
          </div>
        </div>
      </header>
      <main className={home ? "home-page" : "workspace-page"}>
        {home && (
          <section className="hero">
            <Wave />
            <div className="wrapmain hero-inner">
              <div className="copy">
                <div className="eyebrow">
                  <Sparkles size={16} /> AI-powered analytics
                </div>
                <h1>
                  Turn your data into
                  <br />
                  <span>business intelligence.</span>
                </h1>
                <p>
                  Discover trends, forecast performance and make smarter
                  decisions with your business data.
                </p>
                <div className="actions heroactions">
                  {how}
                </div>
              </div>
              <div
                className="upload"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node))
                    setDrag(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  selectFiles(e.dataTransfer.files);
                }}
              >
                <h2>Upload your data and get insights</h2>
                <button
                  className={"drop" + (drag ? " dragging" : "")}
                  onClick={choose}
                  aria-label="Browse files to upload"
                >
                  <span className="cloud">
                    <CloudUpload size={35} strokeWidth={1.7} />
                  </span>
                  <strong>
                    {drag ? (
                      "Release to upload"
                    ) : (
                      <>
                        Drag &amp; drop or <u>browse files</u>
                      </>
                    )}
                  </strong>
                  <small>Excel, CSV, PDF &amp; images · {uploadMB} MB per file</small>
                </button>
                <div className="formats">
                  {sources.slice(0, 6).map(([name], i) => (
                    <button
                      className="format"
                      key={name}
                      onClick={() =>
                        open(
                          i === 0
                            ? "Connect Tally"
                            : i === 1
                              ? "Connect Marg"
                              : "Supported formats",
                        )
                      }
                    >
                      <span className="fileicon">
                        <Format i={i} />
                      </span>
                      {name}
                    </button>
                  ))}
                  <button
                    className="format"
                    onClick={() => open("Supported formats")}
                  >
                    <span className="fileicon">
                      <Plus size={21} />
                    </span>
                    More
                  </button>
                </div>
                <div className="hub">
                  <button onClick={() => open("Connect data")}>
                    <Cable size={16} />
                    Connect software
                  </button>
                  <button onClick={() => open("Scan documents")}>
                    <ScanText size={16} />
                    Scan documents
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
        <section
          hidden={home}
          ref={dash}
          className={"wrapmain workspace innerpage" + (tab === 1 ? " studio-page" : "")}
        >
          <details className="workspace-options"><summary>Workspace options &amp; recovery</summary>
          <WorkspaceControls owner={status === "ok" ? (user?.email || "guest") : null} docs={docs} active={active} tab={tab}
            restore={(restored, index, view) => { setDocs(restored); setActive(index); setTab(view); setPair(""); }} refreshed={() => void refresh()} />
          <ServiceStatus />
          </details>
          {!home && <>
          {calculating && <div className="callout" role="status">{analysisError || "Calculating this dataset in a background worker…"}</div>}
          <div className={calculating ? "calculation-pending" : ""} inert={calculating || undefined}>
          {tab !== 1 && <div className="between titlebar">
            <div className="actions titleleft">
              <h2>{tab ? sections[tab] : "Dashboard"}</h2>
              {tab !== 3 && hasData && sheetPicker}
            </div>
            <div className="actions tools">
              {goUpload}
              {(tab === 0 || tab === 2) && a.span > 0 && (
                <Selector
                  label="Date range"
                  hide
                  icon={<CalendarDays />}
                  value={c.time}
                  set={(time) => config({ ...c, time })}
                  choices={[
                    ["all", "All dates"],
                    ["custom", "Custom dates"],
                    ["12", "Last 12 months"],
                    ["6", "Last 6 months"],
                    ["3", "Last 3 months"],
                    ["1", "Latest month"],
                  ]}
                />
              )}
              {tab !== 3 && hasData && (
                <>
                  <button
                    className="btn square"
                    title="Dashboard settings"
                    aria-label="Dashboard settings"
                    onClick={settings}
                  >
                    <SlidersHorizontal />
                  </button>
                  <button
                    className="btn square"
                    title="Save to reports"
                    aria-label="Save to reports"
                    onClick={saveAs}
                  >
                    <Bookmark />
                  </button>
                  <button className="btn" onClick={() => open("Export")}>
                    <Download />
                    Export
                  </button>
                </>
              )}
            </div>
          </div>}
          {!hasData && (tab === 0 || tab === 2) && <EmptyStudio upload={choose} connect={() => open("Connect data")} sample={() => activate([start(sample())])} />}
          {hasData && tab === 0 && <Filters key={`dashboard-filters-${active}`} sheet={s} config={c} change={config} />}
          {hasData && tab === 2 && <details className="fc-filter-panel"><summary>Filter forecast data · {a.rows.length.toLocaleString()} matching rows{(c.filter || c.filters?.some(f => f.value)) ? " · category filters active" : ""}</summary><Filters key={`forecast-filters-${active}`} sheet={s} config={c} change={config} /></details>}
          {hasData && tab === 0 && s.source !== "Sample data" && <div className="dataset-heading"><span className="eyebrow">YOUR WORKSPACE</span><h1>{s.name}</h1><p>{fmt(a.rows.length)} matching rows · {a.periodTitle} · <button className="textlink" onClick={() => open("Connect data")}>Connect software</button></p></div>}
          <h3 className="printonly">
            BIZINTEL AI · {s.name} · {a.periodTitle} {c.filter}
          </h3>
          {hasData && tab === 0 && link && (
            <Sync
              key={active}
              link={link}
              pair={pair}
              synced={docs[active].synced}
              disconnect={() => {
                update({ ...docs[active], link: undefined });
                setNotice("Disconnected. The last table remains open.");
              }}
              refresh={(sheet) => {
                if (sheet.headers.join("\u001f") !== s.headers.join("\u001f")) {
                  update({ ...start(sheet), link, synced: Date.now() });
                  setNotice(
                    "Columns changed. Check the new dashboard settings.",
                  );
                } else update({ sheet, config: c, link, synced: Date.now() });
              }}
            />
          )}
          {tab === 1 && link && (
            <p className="sub">
              Cleaning works on a copy and ends this table’s live connection.
            </p>
          )}
          {tab !== 3 && isDocument && (
            <div className="between wrap documentbar">
              <b>
                <ScanText size={18} /> {s.name}
              </b>
              <button className="btn" onClick={() => open("Review invoice")}>
                Review invoice
              </button>
            </div>
          )}
          {tab !== 3 && s.note && (
            <div className="callout">
              <Info />
              {s.note}
            </div>
          )}
          {(tab === 0 || tab === 2) && c.filter && (
            <button
              className="chip"
              onClick={() => config({ ...c, filter: "" })}
            >
              {s.headers[c.group]} · {c.filter}
              <X />
            </button>
          )}
          {hasData && tab === 0 && (
            <>
              {p.missing || p.dupes.size ? (
                <button className="callout" onClick={() => nav(1)}>
                  <CircleAlert />
                  <span>
                    {p.missing} missing {p.missing === 1 ? "cell" : "cells"} and{" "}
                    {p.dupes.size} duplicate{" "}
                    {p.dupes.size === 1 ? "row" : "rows"} in this file. Review
                    in Data Studio
                  </span>
                  <ArrowRight />
                </button>
              ) : null}
              {hasMissingDates && (
                <p className="warning">
                  Rows with missing dates are excluded from time charts,
                  forecasts and date filters. All dates includes those rows in
                  the totals.
                </p>
              )}
              {(invalid > 0 || uncosted > 0) && (
                <p className="warning">
                  {invalid} missing measures and {uncosted} missing costs in
                  view. Totals treat them as zero. Review the data before using
                  the figures.
                </p>
              )}
              {!a.rows.length ? (
                <div className="panel empty">
                  <p>There are no records in this selection.</p>
                  <button
                    className="btn"
                    onClick={() => config({ ...c, filter: "", time: "all" })}
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <>
                  <KPIs {...base} missing={p.missing} dupes={p.dupes.size} />
                  <div className="twocol">
                    <section className="panel block">
                      <div className="between wrap">
                        <h3>
                          {metric} {a.span ? "trend" : "by row range"}
                        </h3>
                        <Legend
                          items={[metric, c.cost >= 0 ? "Gross profit" : ""]}
                        />
                      </div>
                      <Trend
                        points={a.series.map((x) => ({
                          label: x.label,
                          full: x.full,
                          v: x.total,
                          alt: c.cost >= 0 ? x.profit : undefined,
                        }))}
                        unit={c.unit}
                        primary={metric}
                        onSelect={(point) => {
                          if (!a.span) return;
                          const date = new Date(Date.parse("1 " + point.full + " UTC"));
                          if (!Number.isFinite(date.getTime())) return;
                          const from = date.toISOString().slice(0, 10);
                          const to = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
                          config({ ...c, time: "custom", from, to }); setNotice("Showing transactions for " + point.full);
                        }}
                        alternate={c.cost >= 0 ? "Gross profit" : undefined}
                      />
                    </section>
                    <Breakdown
                      a={a}
                      s={s}
                      c={c}
                      filter={(filter) => { config({ ...c, filter }); setNotice("Filtered to " + (filter || "all groups") + ". Matching transactions are shown below."); }}
                    />
                  </div>
                  <Insights {...base} />
                  <Records key={active} s={s} p={p} rows={a.rows} preview />
                </>
              )}
            </>
          )}
          {tab === 1 && <>
            <div className="studio-heading between wrap"><div><h1>Data Studio</h1><p className="sub">A clear starting point for your business data.</p></div><div className="actions wrap">{hasData && sheetPicker}{hasData ? <button className="btn primary" onClick={choose}><Plus /> Import data</button> : <button className="btn" disabled>Open Dashboard</button>}</div></div>
            {!hasData ? <EmptyStudio upload={choose} connect={() => open("Connect data")} sample={() => activate([start(sample())])} /> : <Studio key={active} controlRef={studioRef} config={c} owner={status === "ok" ? (user?.email || "guest") : null} datasets={docs.map((doc, id) => ({ id, sheet: doc.sheet })).filter(d => d.id !== active)} create={sheet => activate([start(sheet)])} upload={choose} configure={settings} s={s} p={p} history={current.history || []} change={changeSheet} restore={index => restoreVersion(index)} undo={() => restoreVersion((current.history?.length || 1) - 1, true)} next={view => { if (view === "report") open("Export"); else nav(view === "dashboard" ? 0 : 2); }} />}
            <p className="studio-original"><Check size={16} /> Your original files remain unchanged.</p>
            {docs.some(d => d.sheet.source !== "Sample data") && <section className="studio-recent"><div className="between wrap"><h2>Recent datasets</h2><span className="sub">Open in this workspace · Use recovery to keep across visits</span></div>{docs.map((doc, index) => ({ doc, index })).filter(({ doc }) => doc.sheet.source !== "Sample data").sort((a, b) => (b.doc.lastOpened || "").localeCompare(a.doc.lastOpened || "")).slice(0, 5).map(({ doc, index }) => <div className="studio-recent-item" key={index}><FileSpreadsheet /><div><b>{doc.sheet.name}</b><small>{fmt(doc.sheet.rows.length)} rows · Last opened {doc.lastOpened ? new Date(doc.lastOpened).toLocaleString() : "this session"}</small></div><button className="btn" onClick={() => { selectDoc(index); setNotice("Opened " + doc.sheet.name); }}>{index === active ? "Selected" : "Open"}</button></div>)}</section>}
            <StudioGuide openTool={tool => { if (hasData) studioRef.current?.openTool(tool); else { setRequestedTool(tool); open("Add data to get started"); } }} />
          </>}
          {hasData && tab === 2 && <Forecast key={`forecast-${active}`} s={s} c={c} a={a} configure={settings} change={config} save={saveAs} />}
          {tab === 3 && (
            <>
              <section className="panel block">
                <div className="between wrap">
                  <h3>
                    <FolderOpen /> Open datasets
                  </h3>
                  <button className="btn" disabled={!hasData} onClick={saveAs}>
                    <Bookmark /> Save current view
                  </button>
                </div>
                <p>
                  Open files are temporary. Save a copy to keep it after you
                  close this page.
                </p>
                {docs.map((item, i) => (
                  <div className="lineitem fileitem" key={i}>
                    <Table2 />
                    <div>
                      <b>
                        {item.sheet.name} {i === active && " · Active"}
                      </b>
                      <small>
                        {item.sheet.source} · {fmt(item.sheet.rows.length)} rows
                      </small>
                    </div>
                    <button
                      className="btn"
                      onClick={() => {
                        selectDoc(i);
                        setTab(0);
                        scroll();
                      }}
                    >
                      View
                    </button>
                    {(
                      <button
                        title="Close dataset"
                        aria-label={"Close " + item.sheet.name}
                        className="iconbtn"
                        onClick={() => {
                          if (
                            confirm(
                              "Close this dataset? Any unsaved changes will be lost.",
                            )
                          ) {
                            setDocs(docs.filter((_, j) => i !== j));
                            setActive(
                              i === active
                                ? 0
                                : active > i
                                  ? active - 1
                                  : active,
                            );
                          }
                        }}
                      >
                        <X />
                      </button>
                    )}
                  </div>
                ))}
              </section>
              <section className="panel block">
                <h3>
                  <Bookmark /> Saved reports and datasets
                </h3>
                {user ? (
                  session.items.length ? (
                    session.items.map((x) => (
                      <div className="lineitem fileitem" key={x.id}>
                        {x.kind === "dataset" ? <Database /> : <FileText />}
                        <div>
                          <b>{x.name}</b>
                          <small>
                            {x.kind} · {fmt(x.rows)} rows ·{" "}
                            {new Date(x.when).toLocaleDateString("en-IN")}
                          </small>
                        </div>
                        <button
                          className="btn"
                          disabled={!!busy}
                          onClick={() => retrieve(x)}
                        >
                          Open
                        </button>
                        <button
                          className="iconbtn"
                          aria-label={"Delete " + x.name}
                          onClick={() => {
                            setPending(x);
                            open("Delete saved copy?");
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="empty">
                      Save your first report from the dashboard using the
                      bookmark button.
                    </p>
                  )
                ) : (
                  <div className="empty">
                    <p>Sign in to save your datasets and reports.</p>
                    <button className="btn primary" onClick={account}>
                      Sign in
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
          </div>
          </>}
        </section>
      </main>
      <footer className="wrapmain between wrap">
        <span>© 2026 BIZINTEL AI</span>
        <div className="actions">
          <button onClick={() => open("Supported formats")}>
            File formats
          </button>
          <button onClick={() => open("How it works")}>
            <CircleHelp size={16} /> Help &amp; privacy
          </button>
        </div>
      </footer>
      {notice && (
        <button className="toast" role="status" onClick={() => setNotice("")}>
          {notice}
          <X size={16} />
        </button>
      )}
      {modal && (
        <Dialog key={modal} title={modal} close={close}>
          {modal === "Add data to get started" && <div className="flow"><p>{requestedTool === "clean" ? "Cleaning previews missing-value fixes, duplicate removal and before-and-after changes." : requestedTool === "prepare" ? "Preparation lets you rename columns, set formats, combine datasets and reuse saved steps." : "Inspection shows data quality, unusual values and analysis readiness."} Import a dataset or choose sample data to use these tools.</p><div className="actions wrap"><button className="btn primary" onClick={choose}>Import data</button><button className="btn" onClick={() => activate([start(sample())])}>Try sample data</button></div></div>}
          {modal === "Ask Bizintel" && (hasData ? <Advisor {...base} pair={pair} pairWith={pairWith} /> : <div className="flow"><p>Add a dataset first to ask questions about your records and data quality.</p><button className="btn primary" onClick={choose}>Import data</button></div>)}
          {["Connect data", "Connect Tally", "Connect Marg"].includes(
            modal,
          ) && (
            <Connect
              pair={pair}
              pairWith={pairWith}
              choose={choose}
              initial={modal === "Connect Marg" ? "marg" : "tally"}
              load={(sheet, link) => {
                activate([{ ...start(sheet), link, synced: Date.now() }]);
                setNotice("Register connected. Review the dashboard settings.");
              }}
            />
          )}
          {modal === "Review invoice" && (
            <Review s={s} load={(sheet) => activate([start(sheet)])} />
          )}
          {modal === "Scan documents" && (
            <div className="flow">
              <p>
                Upload a scanned PDF or a photo of a bill. English and Hindi
                text recognition runs in this browser. Review amounts and dates
                in the dashboard before creating an invoice record.
              </p>
              <button className="btn primary" onClick={choose}>
                <ScanText />
                Choose document
              </button>
              <button
                disabled={!!busy}
                className="btn"
                onClick={async () => {
                  try {
                    setBusy("Opening example");
                    const r = await fetch("/ocr/example.pdf");
                    if (!r.ok) throw Error("Example unavailable");
                    setFiles([
                      new File([await r.blob()], "Sample invoice.pdf", {
                        type: "application/pdf",
                      }),
                    ]);
                    setForce(true);
                    setModal("Import data");
                  } catch (e) {
                    setErr(msg(e));
                  } finally {
                    setBusy("");
                  }
                }}
              >
                Try a sample scan
              </button>
            </div>
          )}
          {modal === "Dashboard settings" && (
            <Mapping
              c={c}
              p={p}
              apply={(cfg) => {
                config(cfg);
                close();
              }}
            />
          )}
          {modal === "Import data" && <ImportFlow files={files} ready={(entries) => { activate(entries); setFiles([]); setNotice("Reviewed datasets ready. Enable draft recovery to resume later."); }} />}
          {modal === "Supported formats" && (
            <div className="flow">
              {sources.map(([name, desc], i) => (
                <div className="source" key={i}>
                  <span className="fileicon">
                    <Format i={i} />
                  </span>
                  <div>
                    <b>{name}</b>
                    <p>{desc}</p>
                  </div>
                </div>
              ))}
              <p className="sub">
                Up to 8 files at once, {uploadMB} MB per file. Each table can have up to
                {" "}{maxRows.toLocaleString()} rows, 200 columns and {maxCells.toLocaleString()} cells.
              </p>
              {goUpload}
            </div>
          )}
          {modal === "How it works" && (
            <div className="flow guide">
              <div>
                <h3>
                  <CloudUpload /> 1. Open a file
                </h3>
                <p>
                  Start with sample data or choose your business exports. Switch
                  between sheets using the dataset menu beside Dashboard.
                </p>
              </div>
              <div>
                <h3>
                  <SlidersHorizontal /> 2. Check your numbers
                </h3>
                <p>
                  Use the sliders button to select dates, categories and
                  measures. Time ranges end at the latest date in your file. Use
                  Data Studio to find and remove duplicate rows.
                </p>
              </div>
              <div>
                <h3>
                  <ChartNoAxesCombined /> 3. Explore and forecast
                </h3>
                <p>
                  Select a category to filter your totals. Forecasts compares
                  three models using earlier periods. Ask Bizintel can use a
                  local language model or answer common questions with built-in
                  calculations.
                </p>
              </div>
              <div>
                <h3>
                  <LockKeyhole /> 4. Save only what you need
                </h3>
                <p>
                  {cloudBuild ? "Spreadsheets are processed on this website's server. Other formats open in your browser. Saving sends the active table and settings to your account's cloud storage. Live Tally, Marg and Ollama connections are available in the Windows edition." : localBuild
                    ? "The local Python service reads Excel and CSV files. Other formats open in this browser. The Marg connector contacts the selected Marg API. Saved copies are stored in your local account database."
                    : "Your browser reads files here. Pairing allows this tab to request accounting data and local AI from your Windows app. Saving a dataset or report sends a copy of the full table to your account storage."}{" "}
                  Closing the page clears unsaved work. Use Export for a CSV or
                  printable copy.
                </p>
              </div>
              <button
                className="btn primary"
                onClick={() => {
                  close();
                  nav(0);
                  scroll();
                }}
              >
                Open Dashboard
                <ArrowDown />
              </button>
            </div>
          )}
          {modal === "Export" && (
            <div className="flow"><p>{s.name} · {fmt(a.rows.length)} filtered rows</p>
              <button className="btn primary" onClick={() => { exportCSV(s, a.rows); close(); }}>Download filtered rows as CSV</button>
              <button className="btn" onClick={async () => { try { setBusy("Preparing Excel report"); await exportExcel(s, c); } catch (e) { setErr(msg(e)); } finally { setBusy(""); } }}>Download Excel business report</button>
              <button className="btn" onClick={() => { try { printReport(s, c); } catch (e) { setErr(msg(e)); } }}>Open printable PDF report</button>
              <button className="btn" onClick={async () => { try { setBusy("Preparing PDF report"); await exportPDF(s, c); setNotice("PDF report downloaded"); } catch (e) { setErr(msg(e)); } finally { setBusy(""); } }}>Download PDF business report</button>
              {tab === 1 && <button className="btn" onClick={() => exportCSV(s)}>Download full Data Studio table as CSV</button>}
              <p className="sub">Excel includes summary, all filtered records, forecasts and quality checks. The printable report includes definitions, filters and forecast settings. Use its Print / Save as PDF button.</p>
            </div>
          )}
          {modal === "Save to reports" && (
            <form className="flow" onSubmit={save}>
              <label className="field">
                Name
                <input
                  name="title"
                  required
                  maxLength={72}
                  defaultValue={s.name.slice(0, 72)}
                />
              </label>
              <Selector
                label="Save as"
                value={kind}
                set={setKind}
                choices={[
                  ["report", "Report with current dashboard filters"],
                  ["dataset", "Dataset with default settings"],
                ]}
              />
              <p>
                This stores the full active table, including rows outside your
                filters. It does not include other sheets or the original file.
              </p>
              <button disabled={!!busy} className="btn primary">
                <Bookmark />
                Save copy
              </button>
            </form>
          )}
          {modal === "Delete saved copy?" && (
            <div className="flow">
              <p>
                Permanently remove “{pending?.name}” from your saved files? Any
                open copy stays in this tab.
              </p>
              <button className="btn danger" disabled={!!busy} onClick={remove}>
                Delete saved copy
              </button>
            </div>
          )}
          {modal === "Your account" && user && (
            <div className="flow">
              <h3>{user.name}</h3>
              <p>{user.email}</p>
              <button className="btn" onClick={() => nav(3)}>
                <FolderOpen />
                My reports
              </button>
              <button className="btn" onClick={logout}>
                <LogOut /> Sign out
              </button>
            </div>
          )}
          {modal === "Sign in" && (
            <div className="flow">
              <p>Save your datasets and reopen reports across sessions.</p>
              {cloudBuild && <p className="sub">Cloud pilot · saved files up to 2 MB each, 50 reports and 10 MB per account. New accounts need an access code from the website owner. No email verification or password reset is provided yet.</p>}
              {localBuild ? (
                <form className="flow" onSubmit={auth}>
                  {signup && (
                    <label className="field">
                      Your name
                      <input
                        required
                        name="name"
                        autoComplete="name"
                        maxLength={60}
                      />
                    </label>
                  )}
                  <label className="field">
                    Email
                    <input
                      required
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={180}
                    />
                  </label>
                  <label className="field">
                    Password
                    <input
                      type="password"
                      required
                      name="password"
                      placeholder="At least 10 characters"
                      minLength={10}
                      maxLength={128}
                      autoComplete={
                        signup ? "new-password" : "current-password"
                      }
                    />
                  </label>
                  {signup && cloudBuild && <label className="field">Access code<input name="invite" type="password" required autoComplete="off" maxLength={256} placeholder="Provided by the website owner" /></label>}
                  <button className="btn primary" disabled={!!busy}>
                    {signup ? (cloudBuild ? "Create account" : "Create local account") : "Sign in"}
                  </button>
                  <button
                    className="how"
                    type="button"
                    onClick={() => {
                      setSignup(!signup);
                      setErr("");
                    }}
                  >
                    {signup
                      ? "Already registered? Sign in"
                      : cloudBuild ? "New here? Create an account" : "New here? Create a local account"}
                  </button>
                </form>
              ) : status === "error" ? (
                <button className="btn" onClick={refresh}>
                  Retry account connection
                </button>
              ) : (
                <>
                  <p className="sub">
                    Signing in reloads this page. Export unsaved work before
                    continuing.
                  </p>
                  <button
                    className="btn primary"
                    disabled={!session.signin}
                    onClick={() =>
                      session.signin && location.assign(session.signin)
                    }
                  >
                    Continue with ChatGPT
                    <ArrowUpRight />
                  </button>
                </>
              )}
            </div>
          )}
          {busy && (
            <div className="callout" role="status">
              <LoaderCircle className="spin" />
              {busy}…
            </div>
          )}
          {err && (
            <p role="alert" className="warning">
              {err}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
