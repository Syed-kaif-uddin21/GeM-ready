/*
 * POST /api/vault/seed: loads the 6 generated sample Vault PDFs stored in Supabase Storage
 * (`gem-vault/samples/*.pdf`) and writes their database records into the active workspace,
 * then returns ONLY the rows read back from the database.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS } from "@/lib/mockData";
import type { VaultDocument } from "@/lib/types";
import { uploadVaultObject } from "@/lib/server/supabaseStorage";
import { failed, json, open } from "../../_shared";

export async function POST(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  try {
    let manifestDocs: VaultDocument[] = INITIAL_VAULT_DOCS;
    const manifestPath = join(process.cwd(), "public", "samples", "vault", "manifest.json");
    if (existsSync(manifestPath)) {
      manifestDocs = JSON.parse(readFileSync(manifestPath, "utf8")) as VaultDocument[];
      // Ensure the sample PDFs exist in Storage (especially when running with local fallback storage)
      for (const doc of manifestDocs) {
        if (doc.storage_path) {
          const localPdf = join(process.cwd(), "public", "samples", "vault", doc.file_name);
          if (existsSync(localPdf)) {
            await uploadVaultObject(doc.storage_path, new Uint8Array(readFileSync(localPdf)), "application/pdf").catch(
              () => {}
            );
          }
        }
      }
    }

    const docs = await o.store.seedVault(o.ws, INITIAL_COMPANY, manifestDocs);
    return json({ ok: true, docs, count: docs.length, engine: o.store.engine });
  } catch (e) {
    return failed("vault_seed_failed", e);
  }
}
