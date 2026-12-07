/*
 * Saves the workspace to the app's SQLite database (API routes under /api), as well as to the browser.
 * If the database is off or unreachable, the app keeps working from browser storage alone.
 * The workspace id is a random UUID kept in this browser: it is not a login.
 */
import type { WorkspaceState, AuditRun, CatalogData } from "./server/repo";
import type { VaultDocument } from "./types";

export type SyncMode = "checking" | "database" | "browser" | "error";

const WS_KEY = "gem-ready:workspace-id";
const HEADER = "x-gem-ready-workspace";

export function workspaceId(): string {
  let id = window.localStorage.getItem(WS_KEY);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(WS_KEY, id);
  }
  return id;
}

const headers = (): HeadersInit => ({ [HEADER]: workspaceId(), "content-type": "application/json" });

/** "database" with the saved workspace (or null if none yet), or "browser" when the database is off. */
export async function fetchWorkspace(): Promise<{ mode: "database"; state: WorkspaceState | null } | { mode: "browser" | "error" }> {
  try {
    const res = await fetch("/api/workspace", { headers: headers(), cache: "no-store" });
    if (res.status === 503) return { mode: "browser" };
    if (res.status === 404) return { mode: "database", state: null };
    if (!res.ok) return { mode: "error" };
    return { mode: "database", state: (await res.json()) as WorkspaceState };
  } catch {
    return { mode: "browser" };
  }
}

export async function pushWorkspace(state: WorkspaceState): Promise<boolean> {
  try {
    const res = await fetch("/api/workspace", { method: "PUT", headers: headers(), body: JSON.stringify(state) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteRemoteWorkspace(): Promise<void> {
  try {
    await fetch("/api/workspace", { method: "DELETE", headers: headers() });
  } catch {
    // nothing to do: browser-only mode
  }
}

export async function postAuditRun(run: AuditRun): Promise<void> {
  try {
    await fetch("/api/audit-runs", { method: "POST", headers: headers(), body: JSON.stringify(run) });
  } catch {
    // history is a nice-to-have
  }
}

export async function fetchAuditRuns(): Promise<AuditRun[]> {
  try {
    const res = await fetch("/api/audit-runs", { headers: headers(), cache: "no-store" });
    if (!res.ok) return [];
    return ((await res.json()) as { runs: AuditRun[] }).runs;
  } catch {
    return [];
  }
}

export async function fetchCatalog(): Promise<{ source: "database" | "fallback"; catalog: CatalogData } | null> {
  try {
    const res = await fetch("/api/catalog", { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as { source: "database" | "fallback"; catalog: CatalogData };
  } catch {
    return null;
  }
}

export async function fetchVaultFromDb(): Promise<{ docs: VaultDocument[]; count: number } | null> {
  try {
    const res = await fetch("/api/vault", { headers: { [HEADER]: workspaceId() }, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as { docs: VaultDocument[]; count: number };
  } catch {
    return null;
  }
}

export async function seedVaultInDb(): Promise<VaultDocument[] | null> {
  try {
    const res = await fetch("/api/vault/seed", {
      method: "POST",
      headers: { [HEADER]: workspaceId() },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { docs?: VaultDocument[] };
    return body.docs ?? null;
  } catch {
    return null;
  }
}

export async function deleteVaultDocInDb(docId: string): Promise<VaultDocument[] | null> {
  try {
    const res = await fetch(`/api/vault?id=${encodeURIComponent(docId)}`, {
      method: "DELETE",
      headers: { [HEADER]: workspaceId() },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { docs?: VaultDocument[] };
    return body.docs ?? null;
  } catch {
    return null;
  }
}

export async function uploadVaultFileToStorage(
  file: Blob,
  fileName: string,
  docType: string
): Promise<{
  storage_bucket: string;
  storage_path: string;
  storage_url: string;
  file_size_kb: number;
  mime: string;
} | null> {
  try {
    const form = new FormData();
    form.append("file", file, fileName);
    form.append("docType", docType);
    const res = await fetch("/api/vault/files", {
      method: "POST",
      headers: { [HEADER]: workspaceId() },
      body: form,
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      storage_bucket: string;
      storage_path: string;
      storage_url: string;
      file_size_kb: number;
      mime: string;
    };
  } catch {
    return null;
  }
}
