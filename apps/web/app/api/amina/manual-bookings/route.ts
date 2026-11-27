import { manualBookingInput, manualBookingQuery } from "@lib/amina-manual-contract";
import { AminaError, aminaAuth } from "@lib/aminaAuth";
import { createAminaBooking } from "@lib/aminaManualCreate";
import { aminaServices, aminaSlots } from "@lib/aminaManualRead";
import { readStudioAccountBody } from "@lib/studioAccountRequest";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
const fail = (error: unknown) =>
  error instanceof AminaError
    ? reply({ error: error.message }, error.status)
    : error instanceof z.ZodError
      ? reply({ error: "invalid_request" }, 400)
      : reply({ error: "service_unavailable" }, 503);
export async function GET(request: Request) {
  try {
    const owner = await aminaAuth(request);
    const query = manualBookingQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    return reply(
      "eventTypeId" in query
        ? await aminaSlots(owner, query.eventTypeId, query.date)
        : await aminaServices(owner)
    );
  } catch (e) {
    return fail(e);
  }
}
export async function POST(request: NextRequest) {
  try {
    const owner = await aminaAuth(request, true);
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      return reply({ error: "invalid_request" }, 415);
    const input = manualBookingInput.parse(await readStudioAccountBody(request));
    const result = await createAminaBooking(owner, request.headers.get("idempotency-key") || "", input);
    return reply(result, result.replayed ? 200 : 201);
  } catch (e) {
    return fail(e);
  }
}
