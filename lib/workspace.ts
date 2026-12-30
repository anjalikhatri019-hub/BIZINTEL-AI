import { useEffect, useRef, useState } from "react";
import type { WorkspaceDoc } from "./analytics";
export type Draft = { version: 2; docs: WorkspaceDoc[]; active: number; tab: number; updated: string };
type Stored = { owner: string; enabled: boolean; payload?: Draft };
async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("bizintel-workspaces-v2", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts", { keyPath: "owner" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function access(owner: string, record?: Stored): Promise<Stored | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", record ? "readwrite" : "readonly"), store = tx.objectStore("drafts");
    const request = record ? store.put(record) : store.get(owner);
    tx.oncomplete = () => { db.close(); resolve(record || request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || Error("Draft storage was interrupted")); };
  });
}
export function useDrafts(owner: string | null, payload: Draft) {
  const [state, set] = useState<{ owner: string | null; enabled: boolean; pending?: Draft; message: string }>({ owner: null, enabled: false, message: "Checking recovery" });
  const scope = useRef(owner); scope.current = owner;
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    if (!owner) return;
    void access(owner).then(record => {
      if (active) set({ owner, enabled: !!record?.enabled, pending: record?.payload, message: record?.payload ? "Recovery available" : "Recovery off" });
    }).catch(() => { if (active) set({ owner, enabled: false, message: "Browser storage unavailable — export a backup" }); });
    return () => { active = false; revision.current++; };
  }, [owner]);
  useEffect(() => {
    if (!owner || state.owner !== owner || !state.enabled || state.pending) return;
    const rev = ++revision.current;
    const timer = window.setTimeout(() => {
      set(s => s.owner === owner ? { ...s, message: "Saving draft…" } : s);
      void access(owner, { owner, enabled: true, payload: { ...payload, updated: new Date().toISOString() } }).then(() => {
        if (scope.current === owner && revision.current === rev) set(s => ({ ...s, message: "Draft saved on this device" }));
      }).catch(() => { if (scope.current === owner) set(s => ({ ...s, message: "Draft could not be saved — export a backup" })); });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [owner, payload, state.owner, state.enabled, state.pending]);
  async function toggle(enabled: boolean) {
    if (!owner) return;
    revision.current++;
    try {
      await access(owner, { owner, enabled });
      if (scope.current === owner) set({ owner, enabled, message: enabled ? "Saving draft…" : "Recovery off; stored draft cleared" });
    } catch { set(s => ({ ...s, message: "Cannot change recovery storage" })); }
  }
  return { ...state, toggle, dismiss: () => set(s => ({ ...s, pending: undefined })) };
}
