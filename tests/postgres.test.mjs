// Hosted-database layer (src/lib/server/pg.ts) against real Postgres: PGlite (Postgres compiled to
// WebAssembly) served over a socket, reached with the same driver and options the app uses for Supabase.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import * as P from "../src/lib/server/pg.ts";
import * as AuthRepo from "../src/lib/server/authRepo.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";

// An order as the removed payment screen saved it (made up). The database still keeps orders saved before then.
const storedOrder = {
  id: "o1", contract: "GEMC-SAMPLE-0097", invoice: "INV-0418", item: "400 CNC-machined brackets", amountInr: 1240000,
  orderedOn: "2026-09-02", deliveredOn: "2026-09-29", cracOn: "2026-10-07", invoiceOn: "2026-10-08", agreedDays: 45,
  buyer: "cpse", buyerName: "Sample Central PSU (made up)", big: true, done: [], bankRateOverride: null, sample: false,
};

let pg, server, sql;
const WS = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-8888-7777-6666-555555555555";
const state = (over = {}) => ({
  company: INITIAL_COMPANY,
  vaultDocs: INITIAL_VAULT_DOCS,
  uploadedTenders: [SAMPLE_TENDERS[0]],
  generatedTenderIds: { [SAMPLE_TENDERS[0].id]: true },
  unlockedTenderIds: { [SAMPLE_TENDERS[0].id]: true },
  proUnlocked: false,
  selectedTenderId: SAMPLE_TENDERS[0].id,
  orders: [storedOrder],
  savedAt: "2026-12-06T10:00:00.000Z",
  ...over,
});

before(async () => {
  pg = await PGlite.create();
  server = new PGLiteSocketServer({ db: pg, port: 0, host: "127.0.0.1" });
  await server.start();
  const [, port] = server.getServerConn().split(":");
  // PGlite takes one connection at a time, so the pool is kept to one here.
  sql = P.connectPg(`postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`);
  sql.options.max = 1;
});

after(async () => {
  await sql?.end({ timeout: 1 });
  await server?.stop();
  await pg?.close();
});

test("pg: migrations create gem_ready schema tables with RLS, and running them again changes nothing", async () => {
  assert.equal(await P.migratePg(sql), P.PG_SCHEMA_VERSION);
  assert.equal(await P.migratePg(sql), P.PG_SCHEMA_VERSION);
  const tables = (await sql`select table_name from information_schema.tables where table_schema = 'gem_ready' order by 1`).map((r) => r.table_name);
  assert.deepEqual(tables, [
    "audit_runs",
    "bid_unlocks",
    "companies",
    "company_invitations",
    "company_memberships",
    "company_profiles",
    "meta",
    "payment_orders",
    "rbi_bank_rates",
    "reference_tenders",
    "regulatory_sources",
    "security_audit_logs",
    "seed_defaults",
    "tenders",
    "user_profiles",
    "vault_documents",
    "workspaces",
  ]);
  const noRls = await sql`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                          where n.nspname = 'gem_ready' and c.relkind = 'r' and not c.relrowsecurity`;
  assert.deepEqual([...noRls], [], "row level security is on for every table including meta");
});

test("pg: save then load gives back the same workspace, in the same order", async () => {
  const s = state();
  await P.saveWorkspacePg(sql, WS, s);
  const back = await P.loadWorkspacePg(sql, WS);
  assert.deepEqual(back.company, JSON.parse(JSON.stringify(s.company)));
  assert.deepEqual(back.vaultDocs.map((d) => d.id), s.vaultDocs.map((d) => d.id));
  assert.deepEqual(back.vaultDocs, JSON.parse(JSON.stringify(s.vaultDocs)));
  assert.deepEqual(back.uploadedTenders.map((t) => t.id), [SAMPLE_TENDERS[0].id]);
  assert.deepEqual(back.orders, JSON.parse(JSON.stringify(s.orders)));
  assert.deepEqual(back.generatedTenderIds, s.generatedTenderIds);
  assert.deepEqual(back.unlockedTenderIds, s.unlockedTenderIds);
  assert.equal(back.proUnlocked, s.proUnlocked);
  assert.equal(back.selectedTenderId, s.selectedTenderId);
  assert.equal(back.savedAt, s.savedAt);
  assert.equal((await P.countsPg(sql)).vault_documents, INITIAL_VAULT_DOCS.length);
  assert.equal((await P.countsPg(sql)).bid_unlocks, 1);
  const kinds = await sql`select distinct jsonb_typeof(data) as k from gem_ready.payment_orders
                          union select distinct jsonb_typeof(data) from gem_ready.company_profiles`;
  assert.deepEqual(kinds.map((r) => r.k), ["object"], "records are stored as JSON objects, not as quoted strings");
});

test("pg: saving again replaces: a removed order or certificate is deleted", async () => {
  await P.saveWorkspacePg(sql, WS, state({ orders: [], vaultDocs: INITIAL_VAULT_DOCS.slice(0, 2), savedAt: "2026-12-06T11:00:00.000Z" }));
  const back = await P.loadWorkspacePg(sql, WS);
  assert.equal(back.orders.length, 0);
  assert.equal(back.vaultDocs.length, 2);
  assert.equal(back.savedAt, "2026-12-06T11:00:00.000Z");
});

test("pg: audit history is newest first, and only for a workspace that exists", async () => {
  await P.saveWorkspacePg(sql, WS, state());
  await assert.rejects(P.recordAuditRunPg(sql, "no-such-workspace", { tenderId: "t", gemBidNumber: "G", verdict: "GO", passCount: 9, failCount: 0, verifyCount: 0, runAt: "2026-12-06T09:00:00Z" }));
  await P.recordAuditRunPg(sql, WS, { tenderId: "a", gemBidNumber: "GEM/2026/B/7169996", verdict: "CONDITIONAL", passCount: 8, failCount: 0, verifyCount: 1, runAt: "2026-12-06T09:00:00Z" });
  await P.recordAuditRunPg(sql, WS, { tenderId: "b", gemBidNumber: "GEM/2026/B/8075502", verdict: "CONDITIONAL", passCount: 5, failCount: 0, verifyCount: 4, runAt: "2026-12-06T09:05:00Z" });
  const runs = await P.listAuditRunsPg(sql, WS);
  assert.deepEqual(runs.map((r) => r.gemBidNumber), ["GEM/2026/B/8075502", "GEM/2026/B/7169996"]);
  assert.equal(runs[0].verifyCount, 4);
});

test("pg: what needs attention: certificates expiring within 30 days and unpaid orders (a bad date is skipped)", async () => {
  const docs = [
    { ...INITIAL_VAULT_DOCS[0], id: "soon", expiry_date: "2026-12-20" },
    { ...INITIAL_VAULT_DOCS[1], id: "later", expiry_date: "2027-06-01" },
    { ...INITIAL_VAULT_DOCS[2], id: "none", expiry_date: null },
    { ...INITIAL_VAULT_DOCS[3], id: "typo", expiry_date: "20/12/2026" },
  ];
  const paid = { ...state().orders[0], id: "paid", paidOn: "2026-11-01" };
  const cleared = { ...state().orders[0], id: "cleared", paidOn: "", cracOn: "2026-12-01" };
  await P.saveWorkspacePg(sql, WS, state({ vaultDocs: docs, orders: [...state().orders, paid, cleared] }));
  const a = await P.attentionPg(sql, WS, "2026-12-06");
  assert.deepEqual(a.expiring.map((d) => d.id), ["soon"]);
  assert.deepEqual(a.unpaid.map((o) => o.id), ["o1", "cleared"]);
  assert.equal(a.unpaid[0].days_since_crac, 60);
  assert.equal(typeof a.unpaid[0].amount_inr, "number");
});

test("pg: a half-filled profile or order still saves, with NULL in the missing columns", async () => {
  await P.saveWorkspacePg(sql, OTHER, {
    company: { legal_name: "New Seller" },
    vaultDocs: [{ id: "d1", doc_type: "GST" }],
    uploadedTenders: [],
    generatedTenderIds: {},
    orders: [{ id: "o9", contract: "GEMC-9", cracOn: "2026-10-01", buyer: "cpse", amountInr: "", done: [] }],
    savedAt: "2026-12-06T10:00:00.000Z",
  });
  const [row] = await sql`select delivered_on, amount_inr from gem_ready.payment_orders where workspace_id = ${OTHER}`;
  assert.equal(row.delivered_on, null);
  assert.equal(row.amount_inr, null);
  const a = await P.attentionPg(sql, OTHER, "2026-12-06");
  assert.equal(a.unpaid[0].days_since_crac, 66);
});

test("pg: workspaces are kept apart, and deleting one removes all its records", async () => {
  assert.equal((await P.loadWorkspacePg(sql, OTHER)).orders.length, 1);
  await P.deleteWorkspacePg(sql, WS);
  assert.equal(await P.loadWorkspacePg(sql, WS), null);
  const c = await P.countsPg(sql);
  assert.equal(c.workspaces, 1);
  assert.equal(c.audit_runs, 0, "its audit history went with it");
  assert.equal(c.payment_orders, 1);
  assert.ok(await P.loadWorkspacePg(sql, OTHER));
});

test("pg: the connection label names Supabase or Neon from the host, and never shows the password", () => {
  const s = P.describePg("postgresql://postgres.abcdefgh:s3cret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres");
  assert.equal(s.engine, "Postgres (Supabase)");
  assert.equal(s.host, "aws-0-ap-south-1.pooler.supabase.com");
  assert.ok(!JSON.stringify(s).includes("s3cret"));
  assert.equal(P.describePg("postgres://u:p@ep-cool-name.ap-southeast-1.aws.neon.tech/neondb").engine, "Postgres (Neon)");
});

test("pg: common paste mistakes in DATABASE_URL are caught before connecting, without echoing the password", () => {
  const host = "aws-0-ap-south-1.pooler.supabase.com:5432/postgres";
  const user = "postgresql://postgres.abcdefgh";
  const cases = {
    placeholder: [`${user}:[YOUR-DATABASE-PASSWORD]@${host}`, /in place of \[YOUR-DATABASE-PASSWORD\]/],
    brackets: [`${user}:[Pass%40word99]@${host}`, /square brackets/],
    wrongAt: [`${user}:Pass@word99%40${host}`, /@ in the wrong place/],
    notUrl: ["Pass word", /not a valid connection string/],
  };
  for (const [name, [url, expected]] of Object.entries(cases)) {
    const msg = P.checkDatabaseUrl(url);
    assert.match(msg ?? "", expected, name);
    assert.ok(!/Pass|word99/.test(msg), `${name}: message must not contain the password`);
  }
  assert.equal(P.checkDatabaseUrl(`${user}:Pass%40word99@${host}`), null, "a correct string passes");
});

test("pg: connection errors have the password, user name and a mangled host taken out", () => {
  const good = "postgresql://postgres.abcdefgh:Pass%40word99@aws-0-ap-south-1.pooler.supabase.com:5432/postgres";
  assert.equal(P.scrubSecrets('password authentication failed for user "postgres.abcdefgh"', good), 'password authentication failed for user "***"');
  assert.equal(P.scrubSecrets("bad Pass@word99 and Pass%40word99", good), "bad *** and ***");
  const mangled = "postgresql://postgres.abcdefgh:Pass@word99%40aws-0-ap-south-1.pooler.supabase.com:5432/postgres";
  const out = P.scrubSecrets("getaddrinfo EAI_FAIL word99@aws-0-ap-south-1.pooler.supabase.com", mangled);
  assert.ok(!out.includes("word99"), out);
  assert.equal(P.scrubSecrets(`could not parse ${good}`, good), "could not parse postgresql://***");
});

test("pg: vault seed, storage metadata columns, and single-doc delete", async () => {
  const seeded = await P.seedVaultDocsPg(sql, OTHER, INITIAL_COMPANY, INITIAL_VAULT_DOCS);
  assert.equal(seeded.length, INITIAL_VAULT_DOCS.length);
  const withBucket = seeded.map((d) => ({
    ...d,
    storage_bucket: "gem-vault",
    storage_path: `samples/${d.file_name}`,
    storage_url: `/api/vault/files?bucket=gem-vault&path=${encodeURIComponent(`samples/${d.file_name}`)}`,
    extracted_text: "Sample extracted text",
  }));
  await P.saveWorkspacePg(sql, OTHER, {
    company: INITIAL_COMPANY,
    vaultDocs: withBucket,
    uploadedTenders: [],
    generatedTenderIds: {},
    orders: [],
    savedAt: "2026-12-08T00:00:00.000Z",
  });
  const rows = await sql`select storage_bucket, storage_path, extracted_text from gem_ready.vault_documents where workspace_id = ${OTHER} order by position`;
  assert.equal(rows[0].storage_bucket, "gem-vault");
  assert.match(rows[0].storage_path, /^samples\//);
  assert.equal(rows[0].extracted_text, "Sample extracted text");
  const removed = await P.deleteVaultDocPg(sql, OTHER, withBucket[0].id);
  assert.equal(removed?.id, withBucket[0].id);
  const remaining = await P.listVaultDocsPg(sql, OTHER);
  assert.equal(remaining.length, withBucket.length - 1);
});

test("pg: company onboarding, last-owner trigger guard, and cryptographic email-bound invites", async () => {
  const ownerId = "10000000-0000-4000-8000-000000000001";
  const subuserId = "10000000-0000-4000-8000-000000000002";
  const attackerId = "10000000-0000-4000-8000-000000000003";

  const { companyId, workspaceId } = await AuthRepo.createCompanyWithOwnerPg(sql, {
    userId: ownerId,
    email: "owner@srilakshmi.in",
    fullName: "Raghavendra Rao",
    legalName: "Sri Lakshmi Precision Engineering Pvt. Ltd.",
    pan: "AABCS4821K",
    gstin: "29AABCS4821K1Z5",
    udyamNumber: "UDYAM-KR-03-0048192",
    sellerType: "manufacturer",
    signatoryName: "Raghavendra Rao K.",
  });
  assert.ok(workspaceId);

  const memberships = await AuthRepo.getUserMembershipsPg(sql, ownerId);
  assert.equal(memberships.length, 1);
  assert.equal(memberships[0].role, "owner");

  // Trigger must prevent demoting or deleting the sole active owner
  await assert.rejects(
    AuthRepo.updateMemberPg(sql, {
      companyId,
      actorUserId: ownerId,
      targetUserId: ownerId,
      role: "admin",
      status: "active",
      customPermissions: {},
    }),
    /last active company owner/
  );
  await assert.rejects(
    AuthRepo.removeMemberPg(sql, { companyId, actorUserId: ownerId, targetUserId: ownerId }),
    /last active company owner/
  );

  // Create subuser invite (plaintext token hashed in DB)
  const inv = await AuthRepo.createInvitationPg(sql, {
    companyId,
    actorUserId: ownerId,
    inviteeEmail: "ca@srilakshmi.in",
    role: "finance_guard",
    jobTitle: "Chartered Accountant",
    customPermissions: { can_unlock_bids: true },
  });
  const storedHashRows = await sql`select token_hash from gem_ready.company_invitations where id = ${inv.invitationId}::uuid`;
  assert.notEqual(storedHashRows[0].token_hash, inv.rawToken);
  assert.equal(storedHashRows[0].token_hash, AuthRepo.hashInviteToken(inv.rawToken));

  // Wrong user email cannot hijack another user's invite token
  await assert.rejects(
    AuthRepo.acceptInvitationPg(sql, {
      rawToken: inv.rawToken,
      userId: attackerId,
      userEmail: "attacker@evil.com",
    }),
    /does not match/
  );

  // Intended user accepts cleanly and second reuse fails
  const accepted = await AuthRepo.acceptInvitationPg(sql, {
    rawToken: inv.rawToken,
    userId: subuserId,
    userEmail: "CA@srilakshmi.in",
    fullName: "Meera CA",
  });
  assert.equal(accepted?.companyId, companyId);
  assert.equal(accepted?.role, "finance_guard");

  const reused = await AuthRepo.acceptInvitationPg(sql, {
    rawToken: inv.rawToken,
    userId: subuserId,
    userEmail: "ca@srilakshmi.in",
  });
  assert.equal(reused, null, "single-use token cannot be replayed");

  const team = await AuthRepo.listCompanyTeamPg(sql, companyId);
  assert.equal(team.members.length, 2);
  assert.equal(team.invitations.length, 0);

  const logs = await AuthRepo.listSecurityLogsPg(sql, companyId);
  assert.ok(logs.some((l) => l.action === "company.created"));
  assert.ok(logs.some((l) => l.action === "team.invite_created"));
  assert.ok(logs.some((l) => l.action === "team.invite_accepted"));
});
