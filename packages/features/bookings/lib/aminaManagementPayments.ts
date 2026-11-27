import { randomUUID } from "node:crypto";
import process from "node:process";
import { bookingClient, bookingLiveMode } from "@calcom/app-store/stripepayment/lib/bookingClient";
import { bookingStripeData, verifyBookingIntent } from "@calcom/app-store/stripepayment/lib/bookingPayment";
import { assertStudioStripeOwner } from "@calcom/app-store/stripepayment/lib/studioConnection";
import prisma from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";
import { z } from "zod";
export const manualSnapshot = z
  .object({
    total: z.number().int().nonnegative(),
    paid: z.number().int().nonnegative(),
    currency: z.string(),
    actorId: z.number().int(),
    method: z.literal("studio"),
    invoiceReference: z.string().optional(),
  })
  .passthrough()
  .refine((s) => s.paid <= s.total);
export function storedManual(metadata: unknown, userId: number) {
  if (!metadata || typeof metadata !== "object" || !("studioManualPayment" in metadata)) return null;
  if (typeof metadata.studioManualPayment !== "string") throw Error("Invalid manual snapshot");
  const s = manualSnapshot.parse(JSON.parse(metadata.studioManualPayment));
  if (s.actorId !== userId) throw Error("Invalid manual owner");
  return s;
}
export async function aminaManualForReschedule(uid: string, userId: number | null) {
  if (process.env.FIXMIT_AMINA_MANAGEMENT_ENABLED !== "true" || !userId) return null;
  const owner = await prisma.user.findFirst({
    where: { id: userId, username: "azbeauty", locked: false },
    select: { id: true },
  });
  if (!owner) return null;
  const booking = await prisma.booking.findFirst({
    where: { uid, userId },
    select: { metadata: true, status: true },
  });
  if (!booking || booking.status !== "ACCEPTED") return null;
  const snapshot = storedManual(booking.metadata, userId);
  return snapshot
    ? JSON.stringify({ ...snapshot, invoiceReference: snapshot.invoiceReference || uid })
    : null;
}
export async function prepareAminaPayments(
  tx: Prisma.TransactionClient,
  id: number,
  userId: number,
  mode: "reschedule" | "cancel"
) {
  if (process.env.FIXMIT_AMINA_MANAGEMENT_ENABLED !== "true") return null;
  const owner = await tx.user.findFirst({
    where: { id: userId, username: "azbeauty", locked: false },
    select: { id: true },
  });
  if (!owner) return null;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(73125, ${id})`;
  const booking = await tx.booking.findFirst({
    where: { id, userId },
    select: { uid: true, status: true, rescheduled: true, paid: true, metadata: true },
  });
  if (
    !booking ||
    booking.rescheduled ||
    !(mode === "cancel" ? ["ACCEPTED", "PENDING", "AWAITING_HOST"] : ["ACCEPTED"]).includes(booking.status)
  )
    throw Error("Booking changed");
  const snapshot = storedManual(booking.metadata, userId);
  const payments = await tx.payment.findMany({ where: { bookingId: id }, orderBy: { id: "asc" } });
  if (snapshot && payments.length) throw Error("Conflicting payment evidence");
  if (mode === "reschedule" && payments.some((p) => p.refunded))
    throw Error("Refunded payment requires review");
  if (payments.some((p) => p.paymentOption === "HOLD")) throw Error("Payment requires review");
  for (const p of payments) {
    if (p.success || p.refunded) continue;
    if (p.appId !== "stripe") throw Error("Unsupported pending payment");
    if (p.externalId.startsWith("pi_")) {
      const credentials = bookingStripeData.parse(p.data);
      await assertStudioStripeOwner(credentials.stripeAccount, userId);
      const stripe = await bookingClient(credentials.stripeAccount);
      const intent = await stripe.paymentIntents.retrieve(
        p.externalId,
        {},
        { stripeAccount: credentials.stripeAccount }
      );
      verifyBookingIntent(intent, { ...p, bookingId: id }, await bookingLiveMode(credentials.stripeAccount));
      if (["succeeded", "processing"].includes(intent.status)) throw Error("Payment processing");
      if (intent.status !== "canceled")
        await stripe.paymentIntents.cancel(intent.id, {}, { stripeAccount: credentials.stripeAccount });
    } else if (!p.externalId.startsWith("balance_pending_") && !p.externalId.startsWith("amina_cancelled_"))
      throw Error("Payment requires review");
    const data = p.data && typeof p.data === "object" && !Array.isArray(p.data) ? p.data : {};
    await tx.payment.update({
      where: { id: p.id },
      data: {
        externalId: `${mode === "cancel" ? "amina_cancelled" : "balance_pending"}_${p.uid}`,
        data: { ...data, balanceIntentVersion: randomUUID() },
      },
    });
  }
  return {
    payments: payments.map((p) => ({ id: p.id })),
    paid: booking.paid,
    manual: snapshot
      ? JSON.stringify({ ...snapshot, invoiceReference: snapshot.invoiceReference || booking.uid })
      : null,
  };
}
