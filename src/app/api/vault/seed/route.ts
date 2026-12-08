/*
 * POST /api/vault/seed: loads the 6 generated sample Vault PDFs stored in Supabase Storage
 * (`gem-vault/samples/*.pdf`) into the authenticated caller's company workspace (vault:write).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS } from "@/lib/mockData";
import type { VaultDocument } from "@/lib/types";
import { openAuthed } from "@/lib/server/authContext";
import { recordSecurityLogPg } from "@/lib/server/authRepo";
import { failed, json } from "../../_shared";

export async function POST(req: Request) {
  const ctx = await openAuthed(req, "vault:write");
  if (ctx instanceof Response) return ctx;
  try {
    let manifestDocs: VaultDocument[] = INITIAL_VAULT_DOCS;
    const manifestPath = join(process.cwd(), "public", "samples", "vault", "manifest.json");
    if (existsSync(manifestPath)) {
      manifestDocs = JSON.parse(readFileSync(manifestPath, "utf8")) as VaultDocument[];
    }

    const docs = await ctx.store.seedVault(ctx.ws, INITIAL_COMPANY, manifestDocs);
    await recordSecurityLogPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "vault.samples_seeded",
      targetType: "workspace",
      targetId: ctx.ws,
      metadata: { count: docs.length },
      ipHash: ctx.ipHash,
    }).catch(() => {});

    return json({ ok: true, docs, count: docs.length, engine: ctx.store.engine });
  } catch (e) {
    return failed("vault_seed_failed", e);
  }
}
