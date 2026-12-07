/*
 * /api/vault: reads and removes Vault documents strictly from Postgres / SQLite.
 * Nothing is returned unless it actually exists in the database.
 */
import { failed, json, open } from "../_shared";
import { deleteVaultObject } from "@/lib/server/supabaseStorage";

export async function GET(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  try {
    const docs = await o.store.listVault(o.ws);
    return json({ docs, engine: o.store.engine, count: docs.length });
  } catch (e) {
    return failed("vault_load_failed", e);
  }
}

export async function DELETE(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  const { searchParams } = new URL(req.url);
  const docId = searchParams.get("id");
  if (!docId) return json({ error: "missing_id" }, 400);
  try {
    const removed = await o.store.deleteVaultDoc(o.ws, docId);
    if (removed?.storage_path && removed.storage_path.startsWith("workspaces/")) {
      await deleteVaultObject(removed.storage_path);
    }
    const docs = await o.store.listVault(o.ws);
    return json({ ok: true, docs });
  } catch (e) {
    return failed("vault_delete_failed", e);
  }
}
