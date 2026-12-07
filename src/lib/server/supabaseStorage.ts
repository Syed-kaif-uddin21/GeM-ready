/*
 * Server-side helper for reading and writing Master Vault documents in the
 * Supabase Storage bucket ("gem-vault"), falling back to local disk only if
 * Supabase Storage env vars are absent.
 */
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const VAULT_BUCKET = "gem-vault";

function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), key };
}

export function sanitizeStorageSegment(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_").replace(/_{2,}/g, "_");
}

export function isSafeStoragePath(p: string): boolean {
  return (
    Boolean(p) &&
    !p.startsWith("/") &&
    !p.includes("..") &&
    !p.includes("\\") &&
    /^[A-Za-z0-9._/-]+$/.test(p)
  );
}

function localFallbackPath(objectPath: string): string {
  const root = resolve(process.cwd(), "data", "vault-files");
  const target = resolve(root, objectPath);
  if (!target.startsWith(root)) throw new Error("unsafe storage path");
  return target;
}

export async function uploadVaultObject(
  objectPath: string,
  bytes: Uint8Array,
  contentType: string
): Promise<{ bucket: string; path: string; storageBackend: "supabase" | "local" }> {
  if (!isSafeStoragePath(objectPath)) {
    throw new Error("Invalid storage path");
  }
  const cfg = supabaseConfig();
  if (cfg) {
    const res = await fetch(`${cfg.url}/storage/v1/object/${VAULT_BUCKET}/${objectPath}`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "content-type": contentType || "application/octet-stream",
        "x-upsert": "true",
      },
      body: Buffer.from(bytes),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => res.statusText);
      throw new Error(`Supabase Storage upload failed (${res.status}): ${detail}`);
    }
    return { bucket: VAULT_BUCKET, path: objectPath, storageBackend: "supabase" };
  }

  const filePath = localFallbackPath(objectPath);
  mkdirSync(join(filePath, ".."), { recursive: true });
  writeFileSync(filePath, Buffer.from(bytes));
  return { bucket: VAULT_BUCKET, path: objectPath, storageBackend: "local" };
}

export async function downloadVaultObject(
  objectPath: string
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!isSafeStoragePath(objectPath)) return null;
  const cfg = supabaseConfig();
  if (cfg) {
    const res = await fetch(`${cfg.url}/storage/v1/object/${VAULT_BUCKET}/${objectPath}`, {
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
      },
      cache: "no-store",
    });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) {
      throw new Error(`Supabase Storage download failed (${res.status})`);
    }
    const contentType = res.headers.get("content-type") ?? "application/octet-stream";
    return { bytes: new Uint8Array(await res.arrayBuffer()), contentType };
  }

  const filePath = localFallbackPath(objectPath);
  if (!existsSync(filePath)) return null;
  const ext = objectPath.split(".").pop()?.toLowerCase();
  const mime =
    ext === "pdf"
      ? "application/pdf"
      : ext === "png"
      ? "image/png"
      : ext === "jpg" || ext === "jpeg"
      ? "image/jpeg"
      : ext === "webp"
      ? "image/webp"
      : "application/octet-stream";
  return { bytes: new Uint8Array(readFileSync(filePath)), contentType: mime };
}

export async function deleteVaultObject(objectPath: string): Promise<void> {
  if (!isSafeStoragePath(objectPath)) return;
  const cfg = supabaseConfig();
  if (cfg) {
    await fetch(`${cfg.url}/storage/v1/object/${VAULT_BUCKET}/${objectPath}`, {
      method: "DELETE",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
      },
    }).catch(() => {});
    return;
  }
  const filePath = localFallbackPath(objectPath);
  if (existsSync(filePath)) unlinkSync(filePath);
}
