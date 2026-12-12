/*
 * GET /api/catalog: loads starter defaults, RBI Bank Rates, and statutory sources
 * from Supabase / SQLite when configured, falling back to bundled offline defaults.
 */
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS } from "@/lib/mockData";
import { BANK_RATES, SOURCES } from "@/lib/paymentGuard";
import { getStore } from "@/lib/server/store";
import { json } from "../_shared";

export async function GET() {
  try {
    const store = await getStore();
    if (store) {
      const dbCatalog = await store.catalog();
      if (dbCatalog) {
        return json({
          source: "database",
          engine: store.engine,
          catalog: {
            initialCompany: dbCatalog.initialCompany ?? INITIAL_COMPANY,
            initialVaultDocs: dbCatalog.initialVaultDocs ?? INITIAL_VAULT_DOCS,
            sampleTenders: [],
            bankRates: dbCatalog.bankRates.length ? dbCatalog.bankRates : BANK_RATES,
            sources: Object.keys(dbCatalog.sources).length ? dbCatalog.sources : SOURCES,
          },
        });
      }
    }
  } catch {
    // Fall back to offline defaults if DB is unreachable
  }

  return json({
    source: "fallback",
    catalog: {
      initialCompany: INITIAL_COMPANY,
      initialVaultDocs: INITIAL_VAULT_DOCS,
      sampleTenders: [],
      bankRates: BANK_RATES,
      sources: SOURCES,
    },
  });
}
