/*
 * /api/vault/files: uploads, streams, and deletes Master Vault PDFs & license images
 * stored inside the Supabase Storage bucket `gem-vault`.
 */
import {
  VAULT_BUCKET,
  deleteVaultObject,
  downloadVaultObject,
  isSafeStoragePath,
  sanitizeStorageSegment,
  uploadVaultObject,
} from "@/lib/server/supabaseStorage";
import { isWorkspaceId } from "@/lib/server/repo";
import { WORKSPACE_HEADER, failed, json } from "../../_shared";

const MAX_FILE_BYTES = 15 * 1024 * 1024;

export async function POST(req: Request) {
  const ws = req.headers.get(WORKSPACE_HEADER);
  if (!isWorkspaceId(ws)) {
    return json({ error: "bad_workspace", detail: `Send a workspace id in ${WORKSPACE_HEADER}.` }, 400);
  }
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
    const docType = sanitizeStorageSegment(docTypeRaw) || "document";
    const safeName = sanitizeStorageSegment(file.name || "document.pdf") || "document.pdf";
    const objectPath = `workspaces/${ws}/${docType}/${Date.now().toString(36)}-${safeName}`;
    const mime = file.type || (safeName.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");

    const res = await uploadVaultObject(objectPath, bytes, mime);
    return json({
      ok: true,
      storage_bucket: res.bucket,
      storage_path: res.path,
      storage_url: `/api/vault/files?bucket=${encodeURIComponent(res.bucket)}&path=${encodeURIComponent(res.path)}`,
      storage_backend: res.storageBackend,
      file_size_kb: Math.max(1, Math.round(bytes.byteLength / 1024)),
      mime,
    });
  } catch (e) {
    return failed("storage_upload_failed", e);
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const bucket = searchParams.get("bucket") ?? VAULT_BUCKET;
  const objectPath = searchParams.get("path") ?? "";
  if (bucket !== VAULT_BUCKET || !isSafeStoragePath(objectPath)) {
    return json({ error: "bad_storage_path" }, 400);
  }
  try {
    const file = await downloadVaultObject(objectPath);
    if (!file) return json({ error: "not_found" }, 404);
    const fileName = objectPath.split("/").pop() ?? "document";
    return new Response(Buffer.from(file.bytes), {
      status: 200,
      headers: {
        "content-type": file.contentType,
        "content-disposition": `inline; filename="${fileName.replace(/"/g, "")}"`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    return failed("storage_download_failed", e);
  }
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const bucket = searchParams.get("bucket") ?? VAULT_BUCKET;
  const objectPath = searchParams.get("path") ?? "";
  if (bucket !== VAULT_BUCKET || !isSafeStoragePath(objectPath)) {
    return json({ error: "bad_storage_path" }, 400);
  }
  try {
    await deleteVaultObject(objectPath);
    return json({ ok: true });
  } catch (e) {
    return failed("storage_delete_failed", e);
  }
}
