// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import process from "node:process";
import { getRegularBookingService } from "@calcom/features/bookings/di/RegularBookingService.container";
import {
  aminaManualForReschedule,
  prepareAminaPayments,
} from "@calcom/features/bookings/lib/aminaManagementPayments";
import { fixmitDetailSchema } from "@calcom/lib/amina-management-contract";
import prisma from "@calcom/prisma";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "../app/api/amina/management/route";

const m = vi.hoisted(() => ({
  refund: vi.fn(),
  charge: vi.fn(),
  cancel: vi.fn(),
  retrieve: vi.fn(),
  cancelMail: vi.fn(),
  moveMail: vi.fn(),
}));
vi.mock("@calcom/features/auth/lib/studioAccountSecurity", () => ({
  studioAccountRateLimit: async () => true,
}));
vi.mock("@calcom/features/bookings/lib/payment/processPaymentRefund", () => ({
  processPaymentRefund: m.refund,
}));
vi.mock("@calcom/features/bookings/lib/payment/processNoShowFeeOnCancellation", () => ({
  processNoShowFeeOnCancellation: m.charge,
}));
vi.mock("@calcom/emails/email-manager", () => ({
  sendCancelledEmailsAndSMS: m.cancelMail,
  sendRescheduledEmailsAndSMS: m.moveMail,
  sendScheduledEmailsAndSMS: vi.fn(),
}));
vi.mock("@calcom/app-store/stripepayment/lib/bookingClient", () => ({
  bookingClient: async () => ({ paymentIntents: { retrieve: m.retrieve, cancel: m.cancel } }),
  bookingLiveMode: async () => false,
}));
vi.mock("@calcom/app-store/stripepayment/lib/studioConnection", () => ({
  assertStudioStripeOwner: async () => {},
}));
vi.mock("@calcom/app-store/stripepayment/lib/bookingPayment", () => ({
  bookingStripeData: { parse: () => ({ stripeAccount: "acct_test" }) },
  verifyBookingIntent: () => {},
}));
const raw = "a".repeat(32),
  token = `cal_${raw}`;
let ownerId: number, eventId: number, foreignId: number;
const req = (id: number, body?: unknown, bearer = token) =>
  new NextRequest(`https://fixmit.com/api/amina/management?bookingId=${id}`, {
    method: body ? "PATCH" : "GET",
    headers: { Authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const detail = async (id: number) => {
  const r = await GET(req(id));
  expect(r.status).toBe(200);
  return fixmitDetailSchema.parse(await r.json());
};
async function booking(data: Record<string, unknown> = {}) {
  return prisma.booking.create({
    data: {
      uid: randomUUID(),
      userId: ownerId,
      eventTypeId: eventId,
      title: "Synthetic appointment",
      startTime: new Date(Date.now() + 10 * 86400000),
      endTime: new Date(Date.now() + 10 * 86400000 + 3600000),
      attendees: {
        create: { name: "Synthetic customer", email: "customer@example.test", timeZone: "Europe/Vienna" },
      },
      ...data,
    },
    select: { id: true, uid: true },
  });
}
describe
  .skipIf(process.env.FIXMIT_AMINA_TEST_DB !== "1")
  .sequential("Amina management isolated contract", () => {
    beforeAll(async () => {
      if (process.env.DATABASE_URL !== "postgresql://postgres@127.0.0.1:5432/fixmit_amina_test")
        throw Error("Only synthetic database");
      for (const name of [
        "FIXMIT_AMINA_READ_ENABLED",
        "FIXMIT_AMINA_WRITE_ENABLED",
        "FIXMIT_AMINA_MANAGEMENT_ENABLED",
      ])
        vi.stubEnv(name, "true");
      vi.stubEnv("FIXMIT_BILLING_ENABLED", "false");
      vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "abcdefghjnmkljhjklmnhjklkmnbhjui");
      ownerId = (
        await prisma.user.create({
          data: {
            username: "azbeauty",
            email: "owner@example.test",
            name: "Synthetic Studio",
            timeZone: "Europe/Vienna",
            completedOnboarding: true,
          },
          select: { id: true },
        })
      ).id;
      foreignId = (
        await prisma.user.create({
          data: { username: "foreign", email: "foreign@example.test" },
          select: { id: true },
        })
      ).id;
      const schedule = await prisma.schedule.create({
        data: {
          userId: ownerId,
          name: "Synthetic",
          timeZone: "Europe/Vienna",
          availability: {
            create: {
              days: [0, 1, 2, 3, 4, 5, 6],
              startTime: new Date("1970-01-01T08:00:00Z"),
              endTime: new Date("1970-01-01T18:00:00Z"),
            },
          },
        },
        select: { id: true },
      });
      await prisma.user.update({ where: { id: ownerId }, data: { defaultScheduleId: schedule.id } });
      eventId = (
        await prisma.eventType.create({
          data: {
            userId: ownerId,
            users: { connect: { id: ownerId } },
            title: "Treatment",
            slug: "treatment",
            length: 60,
            scheduleId: schedule.id,
            locations: [{ type: "inPerson", address: "Test street" }],
          },
          select: { id: true },
        })
      ).id;
      await prisma.apiKey.create({
        data: { userId: ownerId, hashedKey: createHash("sha256").update(raw).digest("hex") },
      });
    });
    afterAll(async () => {
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    });
    it("reads the existing Amina detail contract and never exposes payment credentials", async () => {
      const b = await booking();
      const d = await detail(b.id);
      expect(d).toMatchObject({
        id: b.id,
        uid: b.uid,
        canCancel: true,
        canReschedule: true,
        canRecordFullCash: false,
      });
      expect(d.revision).toMatch(/^[a-f0-9]{64}$/);
      expect(d.finance).toBeNull();
    });
    it("scopes booking IDs and keys to the fixed tenant", async () => {
      const b = await booking({ userId: foreignId });
      expect((await GET(req(b.id))).status).toBe(404);
      expect((await GET(req(b.id, undefined, "wrong"))).status).toBe(401);
    });
    it("requires the independent management flag", async () => {
      const b = await booking();
      vi.stubEnv("FIXMIT_AMINA_MANAGEMENT_ENABLED", "false");
      expect((await GET(req(b.id))).status).toBe(403);
      vi.stubEnv("FIXMIT_AMINA_MANAGEMENT_ENABLED", "true");
    });
    it("disallows stale revisions and unconfirmed cancellations", async () => {
      const b = await booking();
      const d = await detail(b.id);
      await prisma.booking.update({ where: { id: b.id }, data: { title: "Changed" } });
      expect(
        (
          await PATCH(
            req(b.id, {
              action: "cancel",
              revision: d.revision,
              reason: "Test cancellation",
              confirmed: true,
            })
          )
        ).status
      ).toBe(409);
      expect(
        (
          await PATCH(
            req(b.id, {
              action: "cancel",
              revision: d.revision,
              reason: "Test cancellation",
              confirmed: false,
            })
          )
        ).status
      ).toBe(400);
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("ACCEPTED");
    });
    it("cancels through the native workflow without deleting the booking", async () => {
      const b = await booking();
      const d = await detail(b.id);
      const response = await PATCH(
        req(b.id, {
          action: "cancel",
          revision: d.revision,
          reason: "Synthetic cancellation",
          confirmed: true,
        })
      );
      const data = await response.json();
      expect(response.status, JSON.stringify(data)).toBe(200);
      expect(data.status).toBe("CANCELLED");
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).cancellationReason).toBe(
        "Synthetic cancellation"
      );
      expect(m.refund).not.toHaveBeenCalled();
      expect(m.charge).not.toHaveBeenCalled();
    });
    it("serializes repeated cancellation requests and sends only one cancellation notice", async () => {
      const b = await booking(),
        d = await detail(b.id),
        before = m.cancelMail.mock.calls.length;
      const results = await Promise.all([
        PATCH(
          req(b.id, {
            action: "cancel",
            revision: d.revision,
            reason: "Concurrent cancellation",
            confirmed: true,
          })
        ),
        PATCH(
          req(b.id, {
            action: "cancel",
            revision: d.revision,
            reason: "Concurrent cancellation",
            confirmed: true,
          })
        ),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(m.cancelMail.mock.calls.length - before).toBe(1);
    });
    it("retains the agreed manual payment amount on cancellation", async () => {
      const b = await booking({
        metadata: {
          studioManualPayment: JSON.stringify({
            total: 4900,
            paid: 0,
            currency: "eur",
            actorId: ownerId,
            method: "studio",
          }),
        },
      });
      const d = await detail(b.id);
      expect(d.finance).toMatchObject({ totalCents: 4900, remainingCents: 4900, canSettleCash: false });
      const response = await PATCH(
        req(b.id, {
          action: "cancel",
          revision: d.revision,
          reason: "Synthetic cancellation",
          confirmed: true,
        })
      );
      expect(response.status).toBe(200);
      const next = await detail(b.id);
      expect(next.finance?.totalCents).toBe(4900);
      expect(next.canCancel).toBe(false);
    });
    it("does not introduce deletion or cash recording actions", async () => {
      const b = await booking(),
        d = await detail(b.id);
      for (const action of ["delete", "cash", "full_cash"])
        expect(
          (await PATCH(req(b.id, { action, revision: d.revision, reason: "Test", confirmed: true }))).status
        ).toBe(400);
    });
    it("protects recurring and seated bookings", async () => {
      const b = await booking({ recurringEventId: "synthetic-series" });
      const d = await detail(b.id);
      expect(d.canCancel).toBe(false);
      expect(d.canReschedule).toBe(false);
    });
    it("preserves the full set of confirmed payment receipts for rescheduling", async () => {
      const b = await booking({ paid: true });
      await prisma.app.upsert({
        where: { slug: "stripe" },
        create: { slug: "stripe", dirName: "stripepayment", keys: {} },
        update: {},
      });
      const first = await prisma.payment.create({
        data: {
          uid: randomUUID(),
          externalId: "pi_paid",
          bookingId: b.id,
          appId: "stripe",
          amount: 2000,
          fee: 0,
          currency: "eur",
          success: true,
          refunded: false,
          paymentOption: "ON_BOOKING",
          data: { kind: "deposit", totalAmount: 4900, depositAmount: 2000 },
        },
      });
      const second = await prisma.payment.create({
        data: {
          uid: randomUUID(),
          externalId: "cash_test",
          bookingId: b.id,
          appId: "stripe",
          amount: 2900,
          fee: 0,
          currency: "eur",
          success: true,
          refunded: false,
          paymentOption: "ON_BOOKING",
          data: { kind: "balance", depositPaymentId: first.id, totalAmount: 4900, settlementMethod: "cash" },
        },
      });
      const result = await prisma.$transaction((tx) => prepareAminaPayments(tx, b.id, ownerId, "reschedule"));
      expect(result?.payments).toEqual([{ id: first.id }, { id: second.id }]);
      expect(m.cancel).not.toHaveBeenCalled();
      const before = await detail(b.id);
      const response = await PATCH(
        req(b.id, {
          action: "cancel",
          revision: before.revision,
          reason: "Cancel without refund",
          confirmed: true,
        })
      );
      expect(response.status).toBe(200);
      expect(await prisma.payment.count({ where: { bookingId: b.id, success: true, refunded: false } })).toBe(
        2
      );
      expect(m.refund).not.toHaveBeenCalled();
      expect(m.charge).not.toHaveBeenCalled();
    });
    it("blocks an online payment that is already processing", async () => {
      const b = await booking({ paid: true });
      await prisma.payment.create({
        data: {
          uid: randomUUID(),
          externalId: "pi_processing",
          bookingId: b.id,
          appId: "stripe",
          amount: 2000,
          fee: 0,
          currency: "eur",
          success: false,
          refunded: false,
          paymentOption: "ON_BOOKING",
          data: {},
        },
      });
      m.retrieve.mockResolvedValue({ status: "processing" });
      await expect(
        prisma.$transaction((tx) => prepareAminaPayments(tx, b.id, ownerId, "cancel"))
      ).rejects.toThrow("Payment processing");
      expect(m.cancel).not.toHaveBeenCalled();
    });
    it("offers slots and reschedules directly through the authenticated Amina endpoint once", async () => {
      const b = await booking({
          metadata: {
            studioManualPayment: JSON.stringify({
              total: 4900,
              paid: 0,
              currency: "eur",
              actorId: ownerId,
              method: "studio",
            }),
          },
        }),
        d = await detail(b.id);
      const day = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
      const slotsResponse = await GET(
        new NextRequest(`https://fixmit.com/api/amina/management?bookingId=${b.id}&date=${day}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      );
      const options = await slotsResponse.json();
      expect(slotsResponse.status, JSON.stringify(options)).toBe(200);
      expect(options.slots.length).toBeGreaterThan(0);
      const start = options.slots[0].start,
        mailsBefore = m.moveMail.mock.calls.length;
      expect(
        (
          await PATCH(
            req(b.id, {
              action: "reschedule",
              revision: d.revision,
              start,
              reason: "Synthetic move",
              confirmed: false,
            })
          )
        ).status
      ).toBe(400);
      const responses = await Promise.all(
        [1, 2].map(() =>
          PATCH(
            req(b.id, {
              action: "reschedule",
              revision: d.revision,
              start,
              reason: "Synthetic move",
              confirmed: true,
            })
          )
        )
      );
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      const next = await responses.find((r) => r.status === 200)!.json();
      expect(next.startTime).toBe(start);
      expect(next.id).not.toBe(b.id);
      expect(next.finance.totalCents).toBe(4900);
      expect(m.moveMail.mock.calls.length - mailsBefore).toBe(1);
      expect((await detail(b.id)).canReschedule).toBe(false);
    });
    it("rejects invalid dates, unavailable times and stale revisions without moving", async () => {
      const b = await booking(),
        d = await detail(b.id);
      const r = await GET(
        new NextRequest(`https://fixmit.com/api/amina/management?bookingId=${b.id}&date=2026-02-31`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      );
      expect(r.status).toBe(400);
      expect(
        (
          await PATCH(
            req(b.id, {
              action: "reschedule",
              revision: d.revision,
              start: "2020-01-01T00:00:00.000Z",
              reason: "Synthetic move",
              confirmed: true,
            })
          )
        ).status
      ).toBe(409);
      await prisma.booking.update({ where: { id: b.id }, data: { title: "Changed" } });
      expect(
        (
          await PATCH(
            req(b.id, {
              action: "reschedule",
              revision: d.revision,
              start: new Date(Date.now() + 20 * 86400000).toISOString(),
              reason: "Synthetic move",
              confirmed: true,
            })
          )
        ).status
      ).toBe(409);
      expect((await detail(b.id)).status).toBe("ACCEPTED");
    });
    it("preserves manual snapshots and stable invoice identity on native rescheduling", async () => {
      const b = await booking({
        metadata: {
          studioManualPayment: JSON.stringify({
            total: 4900,
            paid: 0,
            currency: "eur",
            actorId: ownerId,
            method: "studio",
          }),
        },
      });
      await prisma.eventType.update({
        where: { id: eventId },
        data: {
          price: 9900,
          currency: "eur",
          metadata: { apps: { stripe: { enabled: true, price: 9900, currency: "eur" } } },
        },
      });
      const snapshot = await aminaManualForReschedule(b.uid, ownerId);
      expect(JSON.parse(snapshot!)).toMatchObject({ total: 4900, invoiceReference: b.uid });
      const date = new Date(Date.now() + 12 * 86400000);
      date.setUTCHours(10, 0, 0, 0);
      const result = await getRegularBookingService().createBooking({
        bookingMeta: { userId: ownerId },
        bookingData: {
          eventTypeId: eventId,
          eventTypeSlug: "treatment",
          start: date.toISOString(),
          end: new Date(date.getTime() + 3600000).toISOString(),
          timeZone: "Europe/Vienna",
          language: "de",
          user: "azbeauty",
          metadata: {},
          rescheduleUid: b.uid,
          responses: {
            name: "Synthetic customer",
            email: "customer@example.test",
            location: { value: "Test street", optionValue: "" },
          },
          noEmail: true,
          dub_id: null,
        } as Parameters<ReturnType<typeof getRegularBookingService>["createBooking"]>[0]["bookingData"],
      });
      const stored = await prisma.booking.findUniqueOrThrow({ where: { uid: result.uid } });
      const meta = stored.metadata as Record<string, string>;
      expect(JSON.parse(meta.studioManualPayment)).toMatchObject({
        total: 4900,
        paid: 0,
        invoiceReference: b.uid,
      });
      expect(stored.status).toBe("ACCEPTED");
      expect(result.paymentUid).toBeFalsy();
      expect(await prisma.payment.count({ where: { bookingId: stored.id } })).toBe(0);
      expect((await detail(stored.id)).invoiceKey).toBe(`azbeauty:manual:${b.uid}`);
    });
  });
