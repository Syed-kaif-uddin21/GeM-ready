/*
 * Pure, dependency-free server security validators shared between API route guards
 * and automated Node unit tests.
 */
import type { Permission } from "../rbac.ts";
import type { WorkspaceState } from "./repo.ts";

/**
 * Inspects which workspace slices a PUT /api/workspace call modifies and enforces the
 * exact subrole permissions needed for each mutated slice, preventing field tampering.
 */
export function requiredWorkspacePutPermissions(
  prev: WorkspaceState | null,
  next: WorkspaceState
): Permission[] {
  const perms = new Set<Permission>();
  const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  if (!prev) {
    perms.add("company:edit_profile");
    return [...perms];
  }
  if (!sameJson(prev.company, next.company)) perms.add("company:edit_profile");
  if (!sameJson(prev.vaultDocs, next.vaultDocs)) {
    perms.add("vault:write");
    const nextVaultIds = new Set(next.vaultDocs.map((d) => d.id));
    if (prev.vaultDocs.some((d) => !nextVaultIds.has(d.id))) {
      perms.add("vault:delete");
    }
  }
  if (!sameJson(prev.uploadedTenders, next.uploadedTenders)) perms.add("audit:run");
  if (!sameJson(prev.orders ?? [], next.orders ?? [])) perms.add("payment:write");

  const unlockedChanged =
    !sameJson(prev.unlockedTenderIds ?? {}, next.unlockedTenderIds ?? {}) ||
    Boolean(prev.proUnlocked) !== Boolean(next.proUnlocked);
  if (unlockedChanged) perms.add("audit:unlock");

  if (!sameJson(prev.generatedTenderIds ?? {}, next.generatedTenderIds ?? {})) {
    perms.add("packet:build");
  }

  if (perms.size === 0) perms.add("audit:read");
  return [...perms];
}

/** Validates actual binary file signature (magic bytes) to prevent MIME-spoofed uploads. */
export function verifyAllowedFileMagic(bytes: Uint8Array, mime: string): boolean {
  if (bytes.byteLength < 4) return false;
  // %PDF
  if (mime === "application/pdf") {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }
  // PNG: 89 50 4E 47
  if (mime === "image/png") {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  // JPEG: FF D8 FF
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  // WEBP: RIFF....WEBP
  if (mime === "image/webp" && bytes.byteLength >= 12) {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}
