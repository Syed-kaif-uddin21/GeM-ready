/* GET /api/team: lists active/suspended members and active pending invites for the caller's company. */
import { openAuthed } from "@/lib/server/authContext";
import { listCompanyTeamPg } from "@/lib/server/authRepo";
import { failed, json } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "team:read");
  if (ctx instanceof Response) return ctx;
  try {
    const team = await listCompanyTeamPg(ctx.sql, ctx.companyId);
    return json({
      companyId: ctx.companyId,
      companyName: ctx.membership.companyName,
      actorRole: ctx.membership.role,
      ...team,
    });
  } catch (e) {
    return failed("team_load_failed", e);
  }
}
