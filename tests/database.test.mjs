// Database layer (src/lib/server/repo.ts) against an in-memory SQLite database (node:sqlite).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import * as R from "../src/lib/server/repo.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";
import { sampleOrder, newOrder, evaluateOrder } from "../src/lib/paymentGuard.ts";

const fresh = () => {
  const db = new DatabaseSync(":memory:");
  R.migrate(db);
  return db;
};
const WS = "11111111-2222-3333-4444-555555555555";
const state = (over = {}) => ({
  company: INITIAL_COMPANY,
  vaultDocs: INITIAL_VAULT_DOCS,
  uploadedTenders: [SAMPLE_TENDERS[0]],
  generatedTenderIds: { [SAMPLE_TENDERS[0].id]: true },
  unlockedTenderIds: { [SAMPLE_TENDERS[0].id]: true },
  proUnlocked: false,
  selectedTenderId: SAMPLE_TENDERS[0].id,
  orders: [{ ...sampleOrder(new Date(2026, 11, 6)), id: "o1", sample: false }],
  savedAt: "2026-12-06T10:00:00.000Z",
  ...over,
});

test("migrations: schema version matches and running them again changes nothing", () => {
  const db = new DatabaseSync(":memory:");
  assert.equal(R.migrate(db), R.SCHEMA_VERSION);
  assert.equal(R.migrate(db), R.SCHEMA_VERSION);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
  for (const t of [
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
  ]) {
    assert.ok(tables.includes(t), t);
  }
});

test("save then load gives back the same workspace", () => {
  const db = fresh();
  const s = state();
  R.saveWorkspace(db, WS, s);
  const back = R.loadWorkspace(db, WS);
  assert.deepEqual(back.company, s.company);
  assert.deepEqual(back.vaultDocs, s.vaultDocs);
  assert.deepEqual(back.uploadedTenders.map((t) => t.id), [SAMPLE_TENDERS[0].id]);
  assert.deepEqual(back.orders, s.orders);
  assert.deepEqual(back.generatedTenderIds, s.generatedTenderIds);
  assert.deepEqual(back.unlockedTenderIds, s.unlockedTenderIds);
  assert.equal(back.proUnlocked, s.proUnlocked);
  assert.equal(back.selectedTenderId, s.selectedTenderId);
  assert.equal(back.savedAt, s.savedAt);
  assert.equal(R.counts(db).vault_documents, INITIAL_VAULT_DOCS.length);
  assert.equal(R.counts(db).bid_unlocks, 1);
});

test("saving again replaces: a removed order or certificate is deleted", () => {
  const db = fresh();
  R.saveWorkspace(db, WS, state());
  R.saveWorkspace(db, WS, state({ orders: [], vaultDocs: INITIAL_VAULT_DOCS.slice(0, 2), savedAt: "2026-12-06T11:00:00.000Z" }));
  const back = R.loadWorkspace(db, WS);
  assert.equal(back.orders.length, 0);
  assert.equal(back.vaultDocs.length, 2);
  assert.equal(back.savedAt, "2026-12-06T11:00:00.000Z");
});

test("workspaces are kept apart, and deleting one removes all its records", () => {
  const db = fresh();
  const other = "99999999-8888-7777-6666-555555555555";
  R.saveWorkspace(db, WS, state());
  R.saveWorkspace(db, other, state({ orders: [] }));
  assert.equal(R.loadWorkspace(db, other).orders.length, 0);
  assert.equal(R.loadWorkspace(db, WS).orders.length, 1);
  R.deleteWorkspace(db, WS);
  assert.equal(R.loadWorkspace(db, WS), null);
  assert.equal(R.counts(db).payment_orders, 0);
  assert.equal(R.counts(db).workspaces, 1);
  assert.ok(R.loadWorkspace(db, other));
});

test("audit history: newest first, and only for a workspace that exists", () => {
  const db = fresh();
  assert.throws(() => R.recordAuditRun(db, WS, { tenderId: "t", gemBidNumber: "G", verdict: "GO", passCount: 9, failCount: 0, verifyCount: 0, runAt: "2026-12-06T09:00:00Z" }));
  R.saveWorkspace(db, WS, state());
  R.recordAuditRun(db, WS, { tenderId: "a", gemBidNumber: "GEM/2026/B/7169996", verdict: "CONDITIONAL", passCount: 8, failCount: 0, verifyCount: 1, runAt: "2026-12-06T09:00:00Z" });
  R.recordAuditRun(db, WS, { tenderId: "b", gemBidNumber: "GEM/2026/B/8075502", verdict: "CONDITIONAL", passCount: 5, failCount: 0, verifyCount: 4, runAt: "2026-12-06T09:05:00Z" });
  const runs = R.listAuditRuns(db, WS);
  assert.deepEqual(runs.map((r) => r.gemBidNumber), ["GEM/2026/B/8075502", "GEM/2026/B/7169996"]);
  assert.equal(runs[0].verifyCount, 4);
});

test("what needs attention, in SQL: certificates expiring within 30 days and unpaid orders", () => {
  const db = fresh();
  const docs = [
    { ...INITIAL_VAULT_DOCS[0], id: "soon", expiry_date: "2026-12-20" },
    { ...INITIAL_VAULT_DOCS[1], id: "later", expiry_date: "2027-06-01" },
    { ...INITIAL_VAULT_DOCS[2], id: "none", expiry_date: null },
  ];
  const paid = { ...state().orders[0], id: "paid", paidOn: "2026-11-01" };
  R.saveWorkspace(db, WS, state({ vaultDocs: docs, orders: [...state().orders, paid] }));
  const a = R.attention(db, WS, "2026-12-06");
  assert.deepEqual(a.expiring.map((d) => d.id), ["soon"]);
  assert.deepEqual(a.unpaid.map((o) => o.id), ["o1"]);
  assert.equal(a.unpaid[0].days_since_crac, 60);
});

test("workspace ids: a UUID passes, anything else is refused", () => {
  assert.equal(R.isWorkspaceId(WS), true);
  assert.equal(R.isWorkspaceId("short"), false);
  assert.equal(R.isWorkspaceId("../../etc/passwd"), false);
  assert.equal(R.isWorkspaceId(null), false);
});

// Orders: paid date and new orders

const seller = { size: "small", activity: "manufacturer", udyamRegisteredOn: "2022-05-14", udyamNumber: "UDYAM-KR-03-0048192", name: "Demo Seller" };

test("orders: a paid date stops both clocks, and the interest owed up to that day stays claimable", () => {
  const today = new Date(2026, 11, 6);
  const o = sampleOrder(today); // CRAC 60 days ago, delivered 8 days before CRAC, 45 days agreed
  const crac = new Date(2026, 9, 7);
  const paidOn = new Date(crac); paidOn.setDate(paidOn.getDate() + 50);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const r = evaluateOrder({ ...o, paidOn: iso(paidOn) }, seller, today);
  assert.equal(r.sinceCrac, 50);
  assert.equal(r.msmed.late, 13, "58 days since delivery at payment, 45-day limit");
  assert.match(r.headline, /^Paid on/);
  assert.match(r.reminder, /Interest on delayed payment/);
  const unpaid = evaluateOrder(o, seller, today);
  assert.ok(unpaid.msmed.interest > r.msmed.interest);
});

test("orders: paid on time leaves nothing to chase", () => {
  const today = new Date(2026, 11, 6);
  const o = { ...sampleOrder(today), paidOn: sampleOrder(today).cracOn };
  const r = evaluateOrder(o, seller, today);
  assert.equal(r.gem.late, 0);
  assert.equal(r.ladder.steps.length, 0);
  assert.match(r.reminder, /nothing more to ask/);
});

test("orders: a new order from a bid read from a PDF takes its buyer, item and link", () => {
  const t = { ...SAMPLE_TENDERS[0], id: "pdf-1", source: "pdf", buyer_name: "Indian Institute Of Technology (iit)", title: "Simultaneous DSC & TGA" };
  const o = newOrder(new Date(2026, 11, 6), t);
  assert.equal(o.tenderId, "pdf-1");
  assert.equal(o.buyerName, "Indian Institute Of Technology (iit)");
  assert.equal(o.item, "Simultaneous DSC & TGA");
  assert.match(o.id, /^order-/);
  assert.notEqual(newOrder(new Date(2026, 11, 6)).id, o.id);
});

test("a half-filled profile or order still saves (missing fields are stored as NULL), and counts as unpaid", () => {
  const db = fresh();
  R.saveWorkspace(db, WS, {
    company: { legal_name: "New Seller" },
    vaultDocs: [{ id: "d1", doc_type: "GST" }],
    uploadedTenders: [],
    generatedTenderIds: {},
    orders: [{ id: "o9", contract: "GEMC-9", cracOn: "2026-10-01", buyer: "cpse", done: [], seller: true }],
    savedAt: "2026-12-06T10:00:00.000Z",
  });
  const back = R.loadWorkspace(db, WS);
  assert.equal(back.company.legal_name, "New Seller");
  assert.equal(back.orders[0].contract, "GEMC-9");
  const a = R.attention(db, WS, "2026-12-06");
  assert.deepEqual(a.unpaid.map((o) => o.id), ["o9"]);
  assert.equal(a.unpaid[0].days_since_crac, 66);
  const row = db.prepare("SELECT delivered_on, amount_inr FROM payment_orders WHERE id = 'o9'").get();
  assert.equal(row.delivered_on, null);
  assert.equal(row.amount_inr, null);
});
