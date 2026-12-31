"use client";
import { useMemo, useRef, useState } from "react";
import { useDrafts, type Draft } from "../lib/workspace";
import { checkedDocs, download } from "../lib/reports";
import { api } from "../lib/files";
import type { WorkspaceDoc } from "../lib/analytics";
export function WorkspaceControls({ owner, docs, active, tab, restore, refreshed }: {
  owner: string | null; docs: WorkspaceDoc[]; active: number; tab: number;
  restore: (docs: WorkspaceDoc[], active: number, tab: number) => void; refreshed: () => void;
}) {
  const payload = useMemo<Draft>(() => ({ version: 2, docs: docs.map(d => ({ sheet: d.sheet, config: d.config, history: d.history, saved: d.saved, lastOpened: d.lastOpened })), active, tab, updated: "" }), [docs, active, tab]);
  const draft = useDrafts(owner, payload), file = useRef<HTMLInputElement>(null), accountFile = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  function recover(value: Draft) {
    const verified = checkedDocs(value.docs);
    restore(verified, Math.max(0, Math.min(verified.length - 1, Number(value.active) || 0)), [0, 1, 2, 3].includes(value.tab) ? value.tab : 0);
    draft.dismiss(); setMessage("Workspace restored. Live connectors must be connected again.");
  }
  async function importBackup(selected?: File, reports = false) {
    if (!selected) return;
    try {
      if (selected.size > 20 * 1024 * 1024) throw Error("Choose a backup up to 20 MiB.");
      const data = JSON.parse(await selected.text());
      if (reports) {
        const result = await api("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
        setMessage(`${result.restored} reports restored as new copies. Existing reports are unchanged.`); refreshed();
      } else {
        if (data.format !== "bizintel-workspace" || data.version !== 2) throw Error("Choose a BIZINTEL workspace backup.");
        checkedDocs(data.docs);
        if (docs.some(d => d.sheet.source !== "Sample data") && !window.confirm("Replace the open workspace with this backup? Export your current workspace first if needed.")) return;
        recover(data);
      }
    } catch (e) { setMessage((e as Error).message); }
  }
  function backup() {
    const data = JSON.stringify({ format: "bizintel-workspace", ...payload });
    if (new Blob([data]).size > 20 * 1024 * 1024) { setMessage("Workspace exceeds 20 MiB. Close some datasets or reduce undo history before backing up."); return; }
    download("BIZINTEL-workspace.json", data); setMessage("Workspace backup downloaded. It contains business data; keep it in your local folder.");
  }
  return <div className="workspace-controls">
    <div className="between wrap"><label><input type="checkbox" checked={draft.owner === owner && draft.enabled} disabled={!owner} onChange={e => void draft.toggle(e.target.checked)} /> Recover drafts on this device</label>
      <span role="status" className="sub">{draft.owner === owner ? draft.message : "Checking recovery"}</span>
      <span className="chip">{!docs.length ? "Empty workspace" : docs[active]?.sheet.source === "Sample data" ? "Sample data" : docs[active]?.saved ? "Saved report" : "Unsaved report changes"}</span></div>
    {draft.pending && draft.owner === owner && <div className="callout"><span>Recover workspace from {new Date(draft.pending.updated).toLocaleString()}?</span><button className="btn primary" onClick={() => { try { recover(draft.pending!); } catch (e) { setMessage((e as Error).message); } }}>Recover workspace</button><button className="btn" onClick={() => void draft.toggle(draft.enabled)}>Discard stored draft</button></div>}
    <details><summary>Workspace backups & recovery</summary><p className="sub">Recovery is optional and separated by account on this browser. Guest drafts belong to this browser profile. Turning recovery off clears its stored draft. Backups exclude passwords, sessions and connector credentials.</p>
      <div className="actions wrap"><button className="btn" onClick={backup}>Back up workspace</button><button className="btn" onClick={() => file.current?.click()}>Restore workspace</button>
      {owner && owner !== "guest" && <><button className="btn" onClick={async () => { try { download("BIZINTEL-saved-reports.json", JSON.stringify(await api("/api/backup"))); setMessage("Saved reports backup downloaded."); } catch (e) { setMessage((e as Error).message); } }}>Back up saved reports</button><button className="btn" onClick={() => accountFile.current?.click()}>Restore saved reports</button></>}</div>
      <input hidden ref={file} type="file" accept=".json" onChange={e => { void importBackup(e.target.files?.[0]); e.target.value = ""; }} />
      <input hidden ref={accountFile} type="file" accept=".json" onChange={e => { void importBackup(e.target.files?.[0], true); e.target.value = ""; }} />
    </details>{message && <p role="status" className="sub">{message}</p>}
  </div>;
}
