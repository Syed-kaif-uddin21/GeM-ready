import { test } from "node:test";
import assert from "node:assert/strict";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";
import { hasPermission } from "../src/lib/rbac.ts";
import { isSafeStoragePath, sanitizeStorageSegment } from "../src/lib/server/supabaseStorage.ts";
import {
  requiredWorkspacePutPermissions,
  verifyAllowedFileMagic,
} from "../src/lib/server/securityGuards.ts";

const makeState = (over = {}) => ({
  company: { ...INITIAL_COMPANY },
  vaultDocs: INITIAL_VAULT_DOCS.map((d) => ({ ...d })),
  uploadedTenders: [],
  generatedTenderIds: {},
  unlockedTenderIds: {},
  proUnlocked: false,
  selectedTenderId: SAMPLE_TENDERS[0].id,
  orders: [],
  savedAt: "2026-12-08T00:00:00.000Z",
  ...over,
});

test("storage safety: blocks path traversal, leading slashes, backslashes, and control chars", () => {
  assert.equal(isSafeStoragePath("companies/1111/pan/cert.pdf"), true);
  assert.equal(isSafeStoragePath("samples/pan-sample.pdf"), true);
  assert.equal(isSafeStoragePath("../etc/passwd"), false);
  assert.equal(isSafeStoragePath("companies/1111/../2222/secret.pdf"), false);
  assert.equal(isSafeStoragePath("/companies/1111/pan/cert.pdf"), false);
  assert.equal(isSafeStoragePath("companies\\1111\\pan\\cert.pdf"), false);
  assert.equal(isSafeStoragePath("companies/1111/pan/cert.pdf\x00.png"), false);
  assert.equal(isSafeStoragePath(""), false);
  assert.equal(sanitizeStorageSegment("../../evil file?.pdf").includes("/"), false);
});

test("file magic validation: accepts genuine PDF/PNG/JPG/WEBP and rejects spoofed executables/HTML", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const webp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  const exe = new TextEncoder().encode("MZ\x90\x00\x03\x00");
  const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");

  assert.equal(verifyAllowedFileMagic(pdf, "application/pdf"), true);
  assert.equal(verifyAllowedFileMagic(png, "image/png"), true);
  assert.equal(verifyAllowedFileMagic(jpg, "image/jpeg"), true);
  assert.equal(verifyAllowedFileMagic(jpg, "image/jpg"), true);
  assert.equal(verifyAllowedFileMagic(webp, "image/webp"), true);

  assert.equal(verifyAllowedFileMagic(exe, "application/pdf"), false);
  assert.equal(verifyAllowedFileMagic(html, "application/pdf"), false);
  assert.equal(verifyAllowedFileMagic(html, "image/png"), false);
  assert.equal(verifyAllowedFileMagic(pdf, "image/png"), false);
  assert.equal(verifyAllowedFileMagic(new Uint8Array([0x25, 0x50]), "application/pdf"), false);
});

test("workspace PUT permission diffing: unchanged slices require only audit:read", () => {
  const prev = makeState();
  const next = makeState({ savedAt: "2026-12-08T01:00:00.000Z" });
  assert.deepEqual(requiredWorkspacePutPermissions(prev, next), ["audit:read"]);
});

test("workspace PUT permission diffing: enforces granular field permissions so subroles fail closed", () => {
  const prev = makeState();

  const companyEdit = makeState({
    company: { ...INITIAL_COMPANY, legal_name: "Modified Corp" },
  });
  const companyPerms = requiredWorkspacePutPermissions(prev, companyEdit);
  assert.equal(companyPerms.includes("company:edit_profile"), true);
  assert.equal(hasPermission({ role: "compliance_officer", status: "active" }, "company:edit_profile"), false);
  assert.equal(hasPermission({ role: "finance_guard", status: "active" }, "company:edit_profile"), false);
  assert.equal(hasPermission({ role: "viewer", status: "active" }, "company:edit_profile"), false);

  const unlockEdit = makeState({
    unlockedTenderIds: { [SAMPLE_TENDERS[0].id]: true },
  });
  const unlockPerms = requiredWorkspacePutPermissions(prev, unlockEdit);
  assert.equal(unlockPerms.includes("audit:unlock"), true);
  assert.equal(hasPermission({ role: "compliance_officer", status: "active" }, "audit:unlock"), false);

  const vaultDelete = makeState({
    vaultDocs: prev.vaultDocs.slice(1),
  });
  const deletePerms = requiredWorkspacePutPermissions(prev, vaultDelete);
  assert.equal(deletePerms.includes("vault:delete"), true);
  assert.equal(hasPermission({ role: "compliance_officer", status: "active" }, "vault:delete"), true);
  assert.equal(hasPermission({ role: "finance_guard", status: "active" }, "vault:delete"), false);
  assert.equal(hasPermission({ role: "viewer", status: "active" }, "vault:delete"), false);

  const paymentEdit = makeState({
    orders: [{ id: "ord-1", buyer: "BHEL", amount: 100000 }],
  });
  const paymentPerms = requiredWorkspacePutPermissions(prev, paymentEdit);
  assert.equal(paymentPerms.includes("payment:write"), true);
  assert.equal(hasPermission({ role: "compliance_officer", status: "active" }, "payment:write"), false);
  assert.equal(hasPermission({ role: "finance_guard", status: "active" }, "payment:write"), true);

  const packetEdit = makeState({
    generatedTenderIds: { [SAMPLE_TENDERS[0].id]: true },
  });
  const packetPerms = requiredWorkspacePutPermissions(prev, packetEdit);
  assert.equal(packetPerms.includes("packet:build"), true);
  assert.equal(hasPermission({ role: "finance_guard", status: "active" }, "packet:build"), false);
  assert.equal(hasPermission({ role: "compliance_officer", status: "active" }, "packet:build"), true);

  const bidUpload = makeState({
    uploadedTenders: [SAMPLE_TENDERS[0]],
  });
  const uploadPerms = requiredWorkspacePutPermissions(prev, bidUpload);
  assert.equal(uploadPerms.includes("audit:run"), true);
  assert.equal(hasPermission({ role: "viewer", status: "active" }, "audit:run"), false);
  assert.equal(hasPermission({ role: "compliance_officer", status: "active" }, "audit:run"), true);
});
