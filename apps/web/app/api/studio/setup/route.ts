import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { ErrorCode } from "@calcom/lib/errorCodes";
import { ErrorWithCode } from "@calcom/lib/errors";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { guardStudioAccountRequest, readStudioAccountBody } from "@lib/studioAccountRequest";
import { saveStudioSetup, setupActionSchema, studioSetupStatus } from "@lib/studioSetup";
import { cookies, headers } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const owner = async () =>
  (await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) }))?.user?.id;
function failure(error: unknown) {
  if (error instanceof z.ZodError) return reply({ error: "bad_request_error" }, 400);
  if (error instanceof ErrorWithCode)
    return reply({ error: error.message }, error.code === ErrorCode.Forbidden ? 403 : 400);
  return reply({ error: "setup_unavailable" }, 503);
}
export async function GET() {
  try {
    const id = await owner();
    if (!id) return reply({ error: "signin_required" }, 401);
    return reply(await studioSetupStatus(id));
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  const denied = await guardStudioAccountRequest(req, "studio-setup");
  if (denied) return denied;
  try {
    const id = await owner();
    if (!id) return reply({ error: "signin_required" }, 401);
    return reply(await saveStudioSetup(id, setupActionSchema.parse(await readStudioAccountBody(req))));
  } catch (error) {
    return failure(error);
  }
}
