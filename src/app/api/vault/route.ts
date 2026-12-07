/*
 * /api/vault: company-scoped Vault CRUD enforced via authenticated RBAC session.
 */
import { openAuthed } from "@/lib/server/authContext";
import { recordSecurityLogPg } from "@/lib/server/authRepo";
import { deleteVaultObject } from "@/lib/server/supabaseStorage";
import { failed, json } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "vault:read");
  if (ctx instanceof Response) return ctx;
  try {
    const docs = await ctx.store.listVault(ctx.ws);
    return json({ docs, engine: ctx.store.engine, count: docs.length });
  } catch (e) {
    return failed("vault_load_failed", e);
  }
}

export async function DELETE(req: Request) {
  const ctx = await openAuthed(req, "vault:delete");
  if (ctx instanceof Response) return ctx;
  const { searchParams } = new URL(req.url);
  const docId = searchParams.get("id");
  if (!docId) return json({ error: "missing_id" }, 400);
  try {
    const removed = await ctx.store.deleteVaultDoc(ctx.ws, docId);
    const companyPrefix = `companies/${ctx.companyId}/`;
    if (removed?.storage_path && removed.storage_path.startsWith(companyPrefix)) {
      await deleteVaultObject(removed.storage_path, ctx.accessToken);
    }
    await recordSecurityLogPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "vault.doc_deleted",
      targetType: "vault_document",
      targetId: docId,
      metadata: { title: removed?.title ?? null },
      ipHash: ctx.ipHash,
    }).catch(() => {});
    const docs = await ctx.store.listVault(ctx.ws);
    return json({ ok: true, docs });
  } catch (e) {
    return failed("vault_delete_failed", e);
  }
}
