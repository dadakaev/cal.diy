import { createHash } from "node:crypto";
import process from "node:process";
import { storedManual } from "@calcom/features/bookings/lib/aminaManagementPayments";
import { readFixmitFinancials } from "@calcom/lib/amina-management-contract";
import prisma from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";
export async function aminaBookingDetail(id: number, userId: number, db: Prisma.TransactionClient = prisma) {
  const b = await db.booking.findFirst({
    where: { id, userId },
    select: {
      id: true,
      uid: true,
      title: true,
      startTime: true,
      endTime: true,
      status: true,
      paid: true,
      metadata: true,
      updatedAt: true,
      rescheduled: true,
      recurringEventId: true,
      eventType: { select: { disableCancelling: true, disableRescheduling: true, seatsPerTimeSlot: true } },
      attendees: { select: { name: true, email: true, phoneNumber: true } },
      payment: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          uid: true,
          amount: true,
          currency: true,
          success: true,
          refunded: true,
          data: true,
          externalId: true,
          appId: true,
          paymentOption: true,
        },
      },
    },
  });
  if (!b) return null;
  const revision = createHash("sha256").update(JSON.stringify(b)).digest("hex");
  const active = b.status === "ACCEPTED" && !b.rescheduled;
  const base = readFixmitFinancials(b.payment, active);
  let finance = base.finance ? { ...base.finance, canSettleCash: false } : null,
    financialReview = base.financialReview;
  let reference = base.invoiceReference || `booking:${b.uid}`;
  try {
    const snapshot = storedManual(b.metadata, userId);
    if (snapshot) {
      if (b.payment.length || snapshot.currency.toUpperCase() !== "EUR" || snapshot.total <= 0)
        throw Error("Payment review");
      finance = {
        totalCents: snapshot.total,
        paidCents: snapshot.paid,
        depositCents: 0,
        remainingCents: snapshot.total - snapshot.paid,
        currency: "EUR",
        canSettleCash: false,
        cashSettled: false,
      };
      financialReview = null;
      reference = `manual:${snapshot.invoiceReference || b.uid}`;
    } else if (b.payment.length === 1) {
      const p = b.payment[0],
        data = p.data && typeof p.data === "object" && !Array.isArray(p.data) ? p.data : {};
      if (
        p.appId === "stripe" &&
        p.paymentOption === "ON_BOOKING" &&
        p.success &&
        !p.refunded &&
        p.amount > 0 &&
        p.currency.toUpperCase() === "EUR" &&
        !data.kind
      ) {
        finance = {
          totalCents: p.amount,
          paidCents: p.amount,
          remainingCents: 0,
          depositCents: 0,
          currency: "EUR",
          canSettleCash: false,
          cashSettled: false,
        };
        financialReview = null;
        reference = `payment:${p.uid}`;
      }
    }
  } catch {
    finance = null;
    financialReview = "Zahlungsstand nicht eindeutig. Bitte in Fixmit prüfen.";
  }
  const simple = !b.recurringEventId && !b.eventType?.seatsPerTimeSlot;
  const cancelSafe = b.payment.every(
    (p) => p.paymentOption !== "HOLD" && (p.success || p.refunded || p.appId === "stripe")
  );
  return {
    id: b.id,
    uid: b.uid,
    invoiceKey: `azbeauty:${reference}`,
    revision,
    title: b.title,
    startTime: b.startTime.toISOString(),
    endTime: b.endTime.toISOString(),
    status: b.status,
    attendees: b.attendees,
    finance,
    financialReview,
    canRecordFullCash: false,
    canCancel:
      !b.rescheduled &&
      ["ACCEPTED", "PENDING", "AWAITING_HOST"].includes(b.status) &&
      simple &&
      cancelSafe &&
      !b.eventType?.disableCancelling,
    canReschedule:
      active && simple && (!b.payment.length || (b.paid && !!finance)) && !b.eventType?.disableRescheduling,
    canWrite: process.env.FIXMIT_AMINA_WRITE_ENABLED === "true",
  };
}
