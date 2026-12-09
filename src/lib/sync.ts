/*
 * Authenticated, company-scoped client sync helpers.
 * Server routes validate the caller's Supabase JWT + active company membership;
 * `x-gem-ready-company` only selects among verified companies the user belongs to.
 */
import type { WorkspaceState, AuditRun, CatalogData } from "./server/repo";
import type { VaultDocument } from "./types";

export interface CompanyMembership {
  companyId: string;
  companyName: string;
  userId: string;
  jobTitle: string | null;
}

export type SyncMode = "checking" | "database" | "browser" | "error";

const WS_KEY = "gem-ready:workspace-id";
const COMPANY_KEY = "gem-ready:active-company";
export const COMPANY_HEADER = "x-gem-ready-company";

export function workspaceId(): string {
  if (typeof window === "undefined") return "server";
  let id = window.localStorage.getItem(WS_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(WS_KEY, id);
  }
  return id;
}

export function getActiveCompanyId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(COMPANY_KEY);
}

export function setActiveCompanyId(companyId: string | null): void {
  if (typeof window === "undefined") return;
  if (companyId) window.localStorage.setItem(COMPANY_KEY, companyId);
  else window.localStorage.removeItem(COMPANY_KEY);
}

const headers = (): HeadersInit => {
  const companyId = getActiveCompanyId();
  return {
    ...(companyId ? { [COMPANY_HEADER]: companyId } : {}),
    "content-type": "application/json",
  };
};

export interface MePayload {
  user: { id: string; email: string; fullName: string | null; emailConfirmed: boolean };
  memberships: CompanyMembership[];
  activeMembership: CompanyMembership | null;
}

export async function fetchMe(): Promise<
  { status: "ok"; data: MePayload } | { status: "unauthenticated" } | { status: "error" }
> {
  try {
    const companyId = getActiveCompanyId();
    const res = await fetch("/api/me", {
      headers: companyId ? { [COMPANY_HEADER]: companyId } : {},
      cache: "no-store",
    });
    if (res.status === 401) return { status: "unauthenticated" };
    if (!res.ok) return { status: "error" };
    return { status: "ok", data: (await res.json()) as MePayload };
  } catch {
    return { status: "error" };
  }
}

export async function fetchWorkspace(): Promise<
  { mode: "database"; state: WorkspaceState | null } | { mode: "browser" | "error" | "unauthorized" }
> {
  try {
    const res = await fetch("/api/workspace", { headers: headers(), cache: "no-store" });
    if (res.status === 401) return { mode: "unauthorized" };
    if (res.status === 503) return { mode: "browser" };
    if (res.status === 404) return { mode: "database", state: null };
    if (!res.ok) return { mode: "error" };
    return { mode: "database", state: (await res.json()) as WorkspaceState };
  } catch {
    return { mode: "browser" };
  }
}

export async function pushWorkspace(state: WorkspaceState): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await fetch("/api/workspace", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify(state),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function deleteRemoteWorkspace(): Promise<void> {
  try {
    await fetch("/api/workspace", { method: "DELETE", headers: headers() });
  } catch {
    // ignore
  }
}

export async function postAuditRun(run: AuditRun): Promise<void> {
  try {
    await fetch("/api/audit-runs", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(run),
    });
  } catch {
    // non-fatal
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
    const companyId = getActiveCompanyId();
    const res = await fetch("/api/vault", {
      headers: companyId ? { [COMPANY_HEADER]: companyId } : {},
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as { docs: VaultDocument[]; count: number };
  } catch {
    return null;
  }
}

export async function seedVaultInDb(): Promise<VaultDocument[] | null> {
  try {
    const companyId = getActiveCompanyId();
    const res = await fetch("/api/vault/seed", {
      method: "POST",
      headers: companyId ? { [COMPANY_HEADER]: companyId } : {},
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
    const companyId = getActiveCompanyId();
    const res = await fetch(`/api/vault?id=${encodeURIComponent(docId)}`, {
      method: "DELETE",
      headers: companyId ? { [COMPANY_HEADER]: companyId } : {},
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
    const companyId = getActiveCompanyId();
    const form = new FormData();
    form.append("file", file, fileName);
    form.append("docType", docType);
    const res = await fetch("/api/vault/files", {
      method: "POST",
      headers: companyId ? { [COMPANY_HEADER]: companyId } : {},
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
