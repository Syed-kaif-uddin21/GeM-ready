import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canAssignRole,
  canModifyMember,
  getEffectivePermissions,
  hasPermission,
  sanitizeCustomPermissions,
} from "../src/lib/rbac.ts";

test("rbac: owner has full permissions even without overrides", () => {
  const owner = { role: "owner", status: "active" };
  assert.equal(hasPermission(owner, "company:delete"), true);
  assert.equal(hasPermission(owner, "audit:unlock"), true);
  assert.equal(hasPermission(owner, "team:manage"), true);
  assert.equal(hasPermission(owner, "vault:delete"), true);
});

test("rbac: suspended members fail closed on every permission", () => {
  const suspendedOwner = {
    role: "owner",
    status: "suspended",
    customPermissions: { can_unlock_bids: true, can_build_packets: true },
  };
  assert.equal(hasPermission(suspendedOwner, "audit:read"), false);
  assert.equal(hasPermission(suspendedOwner, "vault:read"), false);
  assert.equal(hasPermission(suspendedOwner, "company:delete"), false);
});

test("rbac: role capabilities respect GeM subrole boundaries", () => {
  const compliance = { role: "compliance_officer", status: "active" };
  assert.equal(hasPermission(compliance, "vault:write"), true);
  assert.equal(hasPermission(compliance, "packet:build"), true);
  assert.equal(hasPermission(compliance, "audit:unlock"), false);
  assert.equal(hasPermission(compliance, "payment:write"), false);
  assert.equal(hasPermission(compliance, "team:invite"), false);

  const finance = { role: "finance_guard", status: "active" };
  assert.equal(hasPermission(finance, "payment:write"), true);
  assert.equal(hasPermission(finance, "vault:read"), true);
  assert.equal(hasPermission(finance, "vault:write"), false);
  assert.equal(hasPermission(finance, "vault:delete"), false);
  assert.equal(hasPermission(finance, "packet:build"), false);

  const viewer = { role: "viewer", status: "active" };
  assert.equal(hasPermission(viewer, "audit:read"), true);
  assert.equal(hasPermission(viewer, "vault:read"), true);
  assert.equal(hasPermission(viewer, "vault:download"), false);
  assert.equal(hasPermission(viewer, "vault:write"), false);
  assert.equal(hasPermission(viewer, "packet:build"), false);
});

test("rbac: owner overrides selectively toggle allowed scopes without escalating viewer mutations", () => {
  const financeWithUnlock = {
    role: "finance_guard",
    status: "active",
    customPermissions: { can_unlock_bids: true },
  };
  assert.equal(hasPermission(financeWithUnlock, "audit:unlock"), true);

  const externalCaViewer = {
    role: "viewer",
    status: "active",
    customPermissions: { can_download_vault_files: true, can_build_packets: true, can_manage_payment_guard: true },
  };
  const perms = getEffectivePermissions(externalCaViewer.role, externalCaViewer.customPermissions);
  assert.equal(perms.has("vault:download"), true);
  assert.equal(perms.has("packet:build"), false);
  assert.equal(perms.has("payment:write"), false);
});

test("rbac: admin cannot escalate or modify owner or peer admin", () => {
  assert.equal(canAssignRole("admin", "compliance_officer"), true);
  assert.equal(canAssignRole("admin", "viewer"), true);
  assert.equal(canAssignRole("admin", "admin"), false);
  assert.equal(canAssignRole("admin", "owner"), false);

  assert.equal(canModifyMember("admin", "u1", "owner", "u2"), false);
  assert.equal(canModifyMember("admin", "u1", "admin", "u3"), false);
  assert.equal(canModifyMember("admin", "u1", "viewer", "u4", "compliance_officer"), true);
  assert.equal(canModifyMember("admin", "u1", "viewer", "u4", "admin"), false);
  assert.equal(canModifyMember("owner", "u1", "owner", "u1"), false);
});

test("rbac: sanitizeCustomPermissions strips non-boolean / unknown fields", () => {
  assert.deepEqual(
    sanitizeCustomPermissions({
      can_unlock_bids: true,
      can_download_vault_files: "yes",
      evil_admin_override: true,
    }),
    { can_unlock_bids: true }
  );
});
