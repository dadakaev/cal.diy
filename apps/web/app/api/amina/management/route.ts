import process from "node:process";
import { prepareAminaPayments } from "@calcom/features/bookings/lib/aminaManagementPayments";
import handleCancelBooking from "@calcom/features/bookings/lib/handleCancelBooking";
import prisma from "@calcom/prisma";
import { AminaError, aminaAuth } from "@lib/aminaAuth";
import { aminaBookingDetail } from "@lib/aminaManagement";
import { aminaReschedule, aminaRescheduleSlots } from "@lib/aminaReschedule";
import { readStudioAccountBody } from "@lib/studioAccountRequest";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
export const dynamic = "force-dynamic";
const cancelSchema = z
  .object({
    action: z.literal("cancel"),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().trim().min(3).max(500),
    confirmed: z.literal(true),
  })
  .strict();
const bodySchema = z.discriminatedUnion("action", [
  cancelSchema,
  z
    .object({
      action: z.literal("reschedule"),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      start: z.string().datetime(),
      reason: z.string().trim().min(3).max(500),
      confirmed: z.literal(true),
    })
    .strict(),
]);
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
async function handle(req: NextRequest, write: boolean) {
  try {
    if (process.env.FIXMIT_AMINA_MANAGEMENT_ENABLED !== "true")
      return reply({ error: "Management not enabled" }, 403);
    const owner = await aminaAuth(req, write);
    const query = z
      .object({ bookingId: z.coerce.number().int().positive(), date: z.string().optional() })
      .strict()
      .parse(Object.fromEntries(req.nextUrl.searchParams));
    const detail = await aminaBookingDetail(query.bookingId, owner.id);
    if (!detail) return reply({ error: "Not found" }, 404);
    if (!write) {
      if (query.date) {
        if (!detail.canReschedule) return reply({ error: "Not available" }, 409);
        return reply(await aminaRescheduleSlots(owner, detail.id, query.date));
      }
      return reply(detail);
    }
    if (query.date) return reply({ error: "Invalid query" }, 400);
    const input = bodySchema.parse(await readStudioAccountBody(req));
    if (
      input.revision !== detail.revision ||
      !(input.action === "cancel" ? detail.canCancel : detail.canReschedule)
    )
      return reply({ error: "Version conflict" }, 409);
    let resultId = detail.id;
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(73166, ${owner.id})`;
        if (input.action === "cancel")
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(73125, ${detail.id})`;
        const latest = await aminaBookingDetail(detail.id, owner.id, tx);
        if (
          !latest ||
          !(input.action === "cancel" ? latest.canCancel : latest.canReschedule) ||
          latest.revision !== input.revision
        )
          throw new AminaError(409, "Version conflict");
        if (input.action === "reschedule") {
          resultId = await aminaReschedule(owner, detail.id, input.start, input.reason);
          return;
        }
        const prepared = await prepareAminaPayments(tx, detail.id, owner.id, "cancel");
        if (!prepared) throw new AminaError(403, "Not available");
        const result = await handleCancelBooking({
          userId: owner.id,
          bookingData: {
            uid: detail.uid,
            cancellationReason: input.reason,
            cancelledBy: owner.email,
            allRemainingBookings: false,
          },
          skipPaymentActions: true,
        });
        if (!result.success) throw new AminaError(409, "Cancellation not confirmed");
      },
      { timeout: 60000, maxWait: 10000 }
    );
    const result = await aminaBookingDetail(resultId, owner.id);
    if (!result || result.status !== (input.action === "cancel" ? "CANCELLED" : "ACCEPTED"))
      return reply({ error: "Cancellation not confirmed; reload" }, 409);
    return reply(result);
  } catch (e) {
    if (e instanceof AminaError) return reply({ error: e.message }, e.status);
    if (e instanceof z.ZodError) return reply({ error: "Invalid action" }, 400);
    return reply({ error: "Action not confirmed; reload" }, 409);
  }
}
export const GET = (req: NextRequest) => handle(req, false);
export const PATCH = (req: NextRequest) => handle(req, true);
