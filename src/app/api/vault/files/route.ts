/*
 * /api/vault/files: authenticated, company-scoped proxy to private Supabase Storage (`gem-vault`).
 * Enforces RBAC permissions (`vault:write`, `vault:download`, `vault:delete`), company folder
 * isolation (`companies/<company_id>/...`), path safety, and binary magic-byte validation.
 */
import { randomUUID } from "node:crypto";
import { openAuthed, verifyAllowedFileMagic } from "@/lib/server/authContext";
import { recordSecurityLogPg } from "@/lib/server/authRepo";
import {
  VAULT_BUCKET,
  deleteVaultObject,
  downloadVaultObject,
  isSafeStoragePath,
  sanitizeStorageSegment,
  uploadVaultObject,
} from "@/lib/server/supabaseStorage";
import { failed, json } from "../../_shared";

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/png", "image/jpeg", "image/jpg", "image/webp"]);

function canAccessPathForCompany(companyId: string, objectPath: string, allowSamples: boolean): boolean {
  if (!isSafeStoragePath(objectPath)) return false;
  if (objectPath.startsWith(`companies/${companyId}/`)) return true;
  if (allowSamples && objectPath.startsWith("samples/")) return true;
  return false;
}

export async function POST(req: Request) {
  const ctx = await openAuthed(req, "vault:write");
  if (ctx instanceof Response) return ctx;
  try {
    const form = await req.formData();
    const file = form.get("file");
    const docTypeRaw = String(form.get("docType") ?? "document");
    if (!(file instanceof File)) {
      return json({ error: "missing_file" }, 400);
    }
    if (file.size > MAX_FILE_BYTES) {
      return json({ error: "file_too_large", detail: "Maximum file size is 15 MB." }, 413);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const inferredMime =
      file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");

    if (!ALLOWED_MIME.has(inferredMime) || !verifyAllowedFileMagic(bytes, inferredMime)) {
      return json(
        { error: "invalid_file_type", detail: "Only valid PDF, PNG, JPG, or WEBP certificate files are allowed." },
        400
      );
    }

    const docType = sanitizeStorageSegment(docTypeRaw) || "document";
    const safeName = sanitizeStorageSegment(file.name || "document.pdf") || "document.pdf";
    const objectPath = `companies/${ctx.companyId}/${docType}/${randomUUID().slice(0, 8)}-${safeName}`;

    const res = await uploadVaultObject(objectPath, bytes, inferredMime, ctx.accessToken);
    await recordSecurityLogPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "vault.file_uploaded",
      targetType: "storage_object",
      targetId: res.path,
      metadata: { docType, sizeKb: Math.max(1, Math.round(bytes.byteLength / 1024)), mime: inferredMime },
      ipHash: ctx.ipHash,
    }).catch(() => {});

    return json({
      ok: true,
      storage_bucket: res.bucket,
      storage_path: res.path,
      storage_url: `/api/vault/files?bucket=gem-vault&path=${encodeURIComponent(res.path)}`,
      storage_backend: res.storageBackend,
      file_size_kb: Math.max(1, Math.round(bytes.byteLength / 1024)),
      mime: inferredMime,
    });
  } catch (e) {
    return failed("storage_upload_failed", e);
  }
}

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "vault:download");
  if (ctx instanceof Response) return ctx;
  const { searchParams } = new URL(req.url);
  const bucket = searchParams.get("bucket") ?? VAULT_BUCKET;
  const objectPath = searchParams.get("path") ?? "";
  if (bucket !== VAULT_BUCKET || !canAccessPathForCompany(ctx.companyId, objectPath, true)) {
    return json({ error: "forbidden_storage_path" }, 403);
  }
  try {
    const file = await downloadVaultObject(objectPath, ctx.accessToken);
    if (!file) return json({ error: "not_found" }, 404);
    const fileName = objectPath.split("/").pop() ?? "document";
    return new Response(Buffer.from(file.bytes), {
      status: 200,
      headers: {
        "content-type": file.contentType,
        "content-disposition": `inline; filename="${fileName.replace(/["\r\n]/g, "")}"`,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    return failed("storage_download_failed", e);
  }
}

export async function DELETE(req: Request) {
  const ctx = await openAuthed(req, "vault:delete");
  if (ctx instanceof Response) return ctx;
  const { searchParams } = new URL(req.url);
  const bucket = searchParams.get("bucket") ?? VAULT_BUCKET;
  const objectPath = searchParams.get("path") ?? "";
  if (bucket !== VAULT_BUCKET || !canAccessPathForCompany(ctx.companyId, objectPath, false)) {
    return json({ error: "forbidden_storage_path" }, 403);
  }
  try {
    await deleteVaultObject(objectPath, ctx.accessToken);
    await recordSecurityLogPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "vault.file_deleted",
      targetType: "storage_object",
      targetId: objectPath,
      ipHash: ctx.ipHash,
    }).catch(() => {});
    return json({ ok: true });
  } catch (e) {
    return failed("storage_delete_failed", e);
  }
}
