/* POST /api/company: creates a new company workspace and binds the creator as Owner. */
import { requireSessionUser, verifySameOrigin } from "@/lib/server/authContext";
import { createCompanyWithOwnerPg, getUserMembershipsPg } from "@/lib/server/authRepo";
import { getPgSql } from "@/lib/server/pgPool";
import { gstinCheckDigitOk } from "@/lib/docExtractor";
import { failed, json, readJson } from "../_shared";

export async function POST(req: Request) {
  const originErr = verifySameOrigin(req);
  if (originErr) return originErr;

  const identity = await requireSessionUser(req, true);
  if (identity instanceof Response) return identity;

  const body = (await readJson(req)) as Record<string, unknown> | Response;
  if (body instanceof Response) return body;

  const legalName = String(body.legalName ?? "").trim();
  const pan = String(body.pan ?? "").trim().toUpperCase();
  const gstin = String(body.gstin ?? "").trim().toUpperCase();
  const sellerType = body.sellerType === "reseller" ? "reseller" : "manufacturer";
  const udyamNumber = String(body.udyamNumber ?? "").trim().toUpperCase();
  const signatoryName = String(body.signatoryName ?? identity.fullName ?? "").trim();
  const signatoryDesignation = String(body.signatoryDesignation ?? "Managing Director").trim();
  const registeredAddress = String(body.registeredAddress ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const nicCodes = String(body.nicCodes ?? "")
    .match(/\d{4}/g)
    ?.slice(0, 8) ?? [];

  if (legalName.length < 3) return json({ error: "invalid_legal_name", detail: "Enter registered company name." }, 400);
  if (!/^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/.test(pan)) {
    return json({ error: "invalid_pan", detail: "Enter a valid 10-character PAN (e.g. AABCS4821K)." }, 400);
  }
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) || !gstinCheckDigitOk(gstin)) {
    return json({ error: "invalid_gstin", detail: "Enter a valid 15-character GSTIN with valid check digit." }, 400);
  }
  if (sellerType === "manufacturer" && udyamNumber && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(udyamNumber)) {
    return json({ error: "invalid_udyam", detail: "Udyam format should look like UDYAM-KR-03-0048192." }, 400);
  }
  if (signatoryName.length < 2) {
    return json({ error: "invalid_signatory", detail: "Authorised signatory name is required." }, 400);
  }

  const sql = await getPgSql();
  if (!sql) return json({ error: "database_off" }, 503);

  try {
    const existing = await getUserMembershipsPg(sql, identity.userId);
    if (existing.length > 0 && !body.allowAdditionalCompany) {
      return json({ error: "already_in_company", companyId: existing[0].companyId }, 409);
    }

    const created = await createCompanyWithOwnerPg(sql, {
      userId: identity.userId,
      email: identity.email,
      fullName: identity.fullName,
      legalName,
      pan,
      gstin,
      udyamNumber: udyamNumber || null,
      sellerType,
      nicCodes,
      signatoryName,
      signatoryDesignation,
      registeredAddress,
      phone,
      ipHash: identity.ipHash,
    });

    return json({ ok: true, companyId: created.companyId, workspaceId: created.workspaceId });
  } catch (e) {
    return failed("company_create_failed", e);
  }
}
