import { test } from "node:test";
import assert from "node:assert/strict";
import { isSafeStoragePath, sanitizeStorageSegment } from "../src/lib/server/supabaseStorage.ts";
import { verifyAllowedFileMagic } from "../src/lib/server/securityGuards.ts";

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
