// @vitest-environment node

import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import process from "node:process";
import { serverConfig } from "@calcom/lib/serverConfig";
import prisma from "@calcom/prisma";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as getAvailability, PATCH } from "../app/api/amina/availability/route";
import { GET, POST } from "../app/api/amina/manual-bookings/route";
import { fixmitAvailabilitySchema } from "./amina-availability-contract";
import { manualBookingResponse, manualServicesResponse, manualSlotsResponse } from "./amina-manual-contract";

const mail = vi.hoisted(() => vi.fn());
vi.mock("@calcom/emails/templates/attendee-scheduled-email", () => ({
  default: class {
    constructor(
      private args0: unknown,
      private args1: unknown,
      private args2: unknown
    ) {}
    sendEmail(options: unknown) {
      return mail([this.args0, this.args1, this.args2], options);
    }
  },
}));
vi.mock("@calcom/features/auth/lib/studioAccountSecurity", () => ({
  studioAccountRateLimit: async () => true,
}));
const raw = "a".repeat(32),
  token = `cal_${raw}`;
let ownerId: number, eventId: number, scheduleId: number, start: string, date: string;
const day = new Date(Date.now() + 8 * 86400000);
day.setUTCHours(0, 0, 0, 0);
date = day.toISOString().slice(0, 10);
const request = (path: string, body?: unknown, key?: string, bearer = token, method?: string) =>
  new NextRequest(`https://fixmit.com/api/amina/${path}`, {
    method: method || (body ? "POST" : "GET"),
    headers: {
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
      ...(key ? { "idempotency-key": key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const body = () => ({
  eventTypeId: eventId,
  start,
  timeZone: "Europe/Vienna",
  language: "de",
  paymentMode: "studio",
  customer: { name: "Synthetic Customer", email: "customer@example.test" },
  answers: {},
});
describe
  .skipIf(process.env.FIXMIT_AMINA_TEST_DB !== "1")
  .sequential("Amina end-to-end local contract", () => {
    beforeAll(async () => {
      if (process.env.DATABASE_URL !== "postgresql://postgres@127.0.0.1:5432/fixmit_amina_test")
        throw new Error("Only isolated test database permitted");
      vi.stubEnv("FIXMIT_AMINA_READ_ENABLED", "true");
      vi.stubEnv("FIXMIT_AMINA_WRITE_ENABLED", "true");
      vi.stubEnv("FIXMIT_BILLING_ENABLED", "false");
      vi.stubEnv("API_KEY_PREFIX", "cal_");
      vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "abcdefghjnmkljhjklmnhjklkmnbhjui");
      mail.mockResolvedValue("SMTP accepted (mock)");
      const owner = await prisma.user.create({
        data: {
          username: "azbeauty",
          name: "Synthetic Studio",
          email: "owner@example.test",
          emailVerified: new Date(),
          completedOnboarding: true,
          timeZone: "Europe/Vienna",
        },
        select: { id: true },
      });
      ownerId = owner.id;
      const schedule = await prisma.schedule.create({
        data: {
          userId: owner.id,
          name: "Studio",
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
      scheduleId = schedule.id;
      await prisma.user.update({ where: { id: ownerId }, data: { defaultScheduleId: schedule.id } });
      await prisma.apiKey.create({
        data: { userId: ownerId, hashedKey: createHash("sha256").update(raw).digest("hex") },
      });
      const event = await prisma.eventType.create({
        data: {
          userId: ownerId,
          users: { connect: { id: ownerId } },
          title: "Synthetic Treatment",
          slug: "synthetic",
          length: 60,
          scheduleId: schedule.id,
          locations: [{ type: "inPerson", address: "Test Street" }],
          metadata: { serviceDisplayPrice: { enabled: true, amountMinor: 4900, currency: "EUR" } },
        },
        select: { id: true },
      });
      eventId = event.id;
    });
    afterAll(async () => {
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    });
    it("matches the existing Availability schema", async () => {
      const response = await getAvailability(request("availability"));
      expect(response.status).toBe(200);
      const parsed = fixmitAvailabilitySchema.parse(await response.json());
      expect(parsed.schedules[0]).toMatchObject({ id: scheduleId, isDefault: true });
    });
    it("rejects bad keys for reads and writes", async () => {
      expect((await getAvailability(request("availability", undefined, undefined, "wrong"))).status).toBe(
        403
      );
      expect((await GET(request("manual-bookings", undefined, undefined, "wrong"))).status).toBe(401);
      expect((await POST(request("manual-bookings", body(), randomUUID(), "wrong"))).status).toBe(401);
    });
    it("updates own schedule using revision and rejects stale revisions", async () => {
      const old = await (await getAvailability(request("availability"))).json();
      const s = old.schedules[0];
      const input = {
        scheduleId: s.id,
        revision: s.revision,
        periods: [{ days: [0, 1, 2, 3, 4, 5, 6], date: null, start: "09:00", end: "17:00" }],
      };
      const response = await PATCH(request("availability", input, undefined, token, "PATCH"));
      expect(response.status).toBe(200);
      expect(fixmitAvailabilitySchema.parse(await response.json()).schedules[0].periods[0].start).toBe(
        "09:00"
      );
      expect((await PATCH(request("availability", input, undefined, token, "PATCH"))).status).toBe(409);
    });
    it("lists only tenant services and marks unsupported fields", async () => {
      const response = await GET(request("manual-bookings"));
      expect(response.status).toBe(200);
      expect((await response.json()).services[0]).toMatchObject({
        id: eventId,
        manuallyBookable: true,
        price: { amountMinor: 4900, currency: "EUR" },
      });
    });
    it("uses actual slot engine and Studio timezone", async () => {
      const response = await GET(request(`manual-bookings?eventTypeId=${eventId}&date=${date}`));
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result.timeZone).toBe("Europe/Vienna");
      expect(result.slots.length).toBeGreaterThan(0);
      start = result.slots[0].start;
    });
    it("rejects foreign services and arbitrary host/skip inputs", async () => {
      expect((await GET(request(`manual-bookings?eventTypeId=999999&date=${date}`))).status).toBe(404);
      expect(
        (
          await POST(
            request("manual-bookings", { ...body(), userId: 999, skipAvailabilityCheck: true }, randomUUID())
          )
        ).status
      ).toBe(400);
    });
    it("creates one confirmed booking and one confirmation on idempotent retries", async () => {
      const key = randomUUID();
      const response = await POST(request("manual-bookings", body(), key));
      const result = await response.json();
      expect(response.status, JSON.stringify(result)).toBe(201);
      expect(result).toMatchObject({
        booking: { status: "ACCEPTED" },
        payment: { totalMinor: 4900, paidMinor: 0, currency: "EUR", url: null },
        confirmation: { status: "sent" },
        replayed: false,
      });
      manualBookingResponse.parse(result);
      expect(mail).toHaveBeenCalledTimes(1);
      const repeat = await POST(request("manual-bookings", body(), key));
      expect(repeat.status).toBe(200);
      expect(await repeat.json()).toMatchObject({ booking: { uid: result.booking.uid }, replayed: true });
      expect(mail).toHaveBeenCalledTimes(1);
      expect((await POST(request("manual-bookings", { ...body(), notes: "different" }, key))).status).toBe(
        409
      );
      expect((await POST(request("manual-bookings", body(), randomUUID()))).status).toBe(409);
    });
    it("serializes concurrent retries without duplicate booking or mail", async () => {
      const slots = await (await GET(request(`manual-bookings?eventTypeId=${eventId}&date=${date}`))).json();
      start = slots.slots[1].start;
      const key = randomUUID(),
        before = mail.mock.calls.length;
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => POST(request("manual-bookings", body(), key)))
      );
      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.every((r) => [200, 201, 409].includes(r.status))).toBe(true);
      const final = await POST(request("manual-bookings", body(), key.toUpperCase()));
      expect(final.status).toBe(200);
      expect(mail).toHaveBeenCalledTimes(before + 1);
      expect(await prisma.booking.count({ where: { userId: ownerId, startTime: new Date(start) } })).toBe(1);
    });
    it("disables services with unsupported required fields", async () => {
      const extra = await prisma.eventType.create({
        data: {
          userId: ownerId,
          title: "Custom form",
          slug: "custom",
          length: 60,
          locations: [{ type: "inPerson", address: "Test" }],
          bookingFields: [{ name: "consent", type: "boolean", required: true, label: "Consent" }],
        },
        select: { id: true },
      });
      const result = await (await GET(request("manual-bookings"))).json();
      expect(result.services.find((s: { id: number }) => s.id === extra.id)).toMatchObject({
        manuallyBookable: false,
        reason: "unsupported_required_fields",
      });
    });
    it("rejects expired and foreign-owner keys", async () => {
      const raw2 = "b".repeat(32),
        raw3 = "c".repeat(32);
      await prisma.apiKey.create({
        data: {
          userId: ownerId,
          hashedKey: createHash("sha256").update(raw2).digest("hex"),
          expiresAt: new Date(0),
        },
      });
      const user = await prisma.user.create({
        data: { email: "foreign@example.test", username: "foreign" },
        select: { id: true },
      });
      await prisma.apiKey.create({
        data: { userId: user.id, hashedKey: createHash("sha256").update(raw3).digest("hex") },
      });
      for (const raw of [raw2, raw3]) {
        expect((await GET(request("manual-bookings", undefined, undefined, `cal_${raw}`))).status).toBe(401);
        expect(
          (await getAvailability(request("availability", undefined, undefined, `cal_${raw}`))).status
        ).toBe(403);
      }
    });
    it.each([
      "attendeePhoneNumber",
      "notes",
    ])("exposes and enforces required %s before claiming an idempotency key", async (name) => {
      const extra = await prisma.eventType.create({
        data: {
          userId: ownerId,
          title: "Required field",
          metadata: { serviceDisplayPrice: { enabled: true, amountMinor: 4900, currency: "EUR" } },
          slug: `required-${name}`,
          length: 60,
          locations: [{ type: "inPerson", address: "Test" }],
          bookingFields: [{ name, type: "text", required: true, label: name }],
        },
        select: { id: true },
      });
      const result = await (await GET(request("manual-bookings"))).json();
      expect(result.services.find((s: { id: number }) => s.id === extra.id)).toMatchObject({
        manuallyBookable: true,
        [name === "notes" ? "notesRequired" : "phoneRequired"]: true,
      });
      expect(
        (await POST(request("manual-bookings", { ...body(), eventTypeId: extra.id }, randomUUID()))).status
      ).toBe(422);
    });
    it("retains an ambiguous process receipt without creating another booking", async () => {
      const slots = await (await GET(request(`manual-bookings?eventTypeId=${eventId}&date=${date}`))).json();
      const prior = start;
      start = slots.slots[0].start;
      const input = body(),
        key = randomUUID(),
        correlation = createHash("sha256").update(`${ownerId}:${key}`).digest("hex");
      const normalized = { ...input, answers: {}, start: new Date(input.start).toISOString() };
      const h = createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
      await prisma.$executeRaw`INSERT INTO "AminaManualRequest" ("ownerId",key,hash,correlation,status,start,"end") VALUES (${ownerId},${key}::uuid,${h},${correlation},'PROCESSING',${new Date(start)},${new Date(new Date(start).getTime() + 3600000)})`;
      const before = await prisma.booking.count({ where: { userId: ownerId } }),
        beforeMail = mail.mock.calls.length;
      expect((await POST(request("manual-bookings", input, key))).status).toBe(409);
      expect(await prisma.booking.count({ where: { userId: ownerId } })).toBe(before);
      expect(mail).toHaveBeenCalledTimes(beforeMail);
      await prisma.$executeRaw`DELETE FROM "AminaManualRequest" WHERE "ownerId"=${ownerId} AND key=${key}::uuid`;
      start = prior;
    });
    it("prevents overlapping simultaneous Amina bookings with different keys", async () => {
      const slots = await (await GET(request(`manual-bookings?eventTypeId=${eventId}&date=${date}`))).json();
      start = slots.slots[2].start;
      const responses = await Promise.all([
        POST(request("manual-bookings", body(), randomUUID())),
        POST(request("manual-bookings", body(), randomUUID())),
      ]);
      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.filter((r) => r.status === 409)).toHaveLength(1);
      expect(await prisma.booking.count({ where: { userId: ownerId, startTime: new Date(start) } })).toBe(1);
    });
    it("rejects writes when WRITE is disabled without creating a receipt", async () => {
      vi.stubEnv("FIXMIT_AMINA_WRITE_ENABLED", "false");
      try {
        expect((await POST(request("manual-bookings", body(), randomUUID()))).status).toBe(404);
      } finally {
        vi.stubEnv("FIXMIT_AMINA_WRITE_ENABLED", "true");
      }
    });
    it("does not silently treat an unconfigured price as a free service", async () => {
      const service = await prisma.eventType.create({
        data: {
          userId: ownerId,
          title: "Unknown price",
          slug: "unknown-price",
          length: 60,
          locations: [{ type: "inPerson", address: "Test" }],
        },
        select: { id: true },
      });
      const result = await (await GET(request("manual-bookings"))).json();
      expect(result.services.find((s: { id: number }) => s.id === service.id)).toMatchObject({
        manuallyBookable: false,
        reason: "price_not_configured",
      });
      expect(
        (await POST(request("manual-bookings", { ...body(), eventTypeId: service.id }, randomUUID()))).status
      ).toBe(422);
    });
    it("returns unknown after SMTP failure and never resends on retry", async () => {
      const slots = await (await GET(request(`manual-bookings?eventTypeId=${eventId}&date=${date}`))).json();
      start = slots.slots.at(-1).start;
      mail.mockRejectedValueOnce(new Error("synthetic smtp failure"));
      const before = mail.mock.calls.length,
        key = randomUUID();
      const response = await POST(request("manual-bookings", body(), key));
      expect(response.status).toBe(201);
      const result = await response.json();
      expect(result.confirmation.status).toBe("unknown");
      const repeat = await POST(request("manual-bookings", body(), key));
      expect(repeat.status).toBe(200);
      expect((await repeat.json()).booking.uid).toBe(result.booking.uid);
      expect(mail).toHaveBeenCalledTimes(before + 1);
    });
    it("delivers the real confirmation via SMTP for the new Amina route", async () => {
      const messages: string[] = [];
      const server = createServer((socket) => {
        socket.write("220 localhost test SMTP\r\n");
        let buffer = "",
          data = false,
          message = "";
        socket.on("data", (chunk) => {
          buffer += chunk.toString();
          let i;
          while ((i = buffer.indexOf("\r\n")) >= 0) {
            const line = buffer.slice(0, i);
            buffer = buffer.slice(i + 2);
            if (data) {
              if (line === ".") {
                messages.push(message);
                message = "";
                data = false;
                socket.write("250 accepted\r\n");
              } else message += line + "\r\n";
            } else if (line.startsWith("EHLO")) socket.write("250 localhost\r\n");
            else if (line === "DATA") {
              data = true;
              socket.write("354 send message\r\n");
            } else if (line === "QUIT") socket.end("221 bye\r\n");
            else socket.write("250 OK\r\n");
          }
        });
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("SMTP unavailable");
      const transport = serverConfig.transport,
        from = serverConfig.from;
      serverConfig.transport = { host: "127.0.0.1", port: address.port, secure: false };
      serverConfig.from = "studio@example.test";
      try {
        const actual = await vi.importActual<
          typeof import("@calcom/emails/templates/attendee-scheduled-email")
        >("@calcom/emails/templates/attendee-scheduled-email");
        mail.mockImplementationOnce(async (args: ConstructorParameters<typeof actual.default>) => {
          const mode = process.env.INTEGRATION_TEST_MODE;
          process.env.INTEGRATION_TEST_MODE = "false";
          try {
            return await new actual.default(...args).sendEmail({ throwOnError: true });
          } finally {
            process.env.INTEGRATION_TEST_MODE = mode;
          }
        });
        const previous = start;
        const slots = await (
          await GET(request(`manual-bookings?eventTypeId=${eventId}&date=${date}`))
        ).json();
        start = slots.slots[0].start;
        const key = randomUUID(),
          response = await POST(request("manual-bookings", body(), key));
        const result = await response.json();
        expect(response.status, JSON.stringify(result)).toBe(201);
        expect(result.confirmation.status).toBe("sent");
        expect(messages).toHaveLength(1);
        expect(messages[0]).toMatch(/^To:.*customer@example.test/m);
        expect(messages[0]).toContain("STATUS:CONFIRMED");
        expect(messages[0]).not.toContain("/payment/");
        expect((await POST(request("manual-bookings", body(), key))).status).toBe(200);
        expect(messages).toHaveLength(1);
        mkdirSync("/workspace/work/amina-release", { recursive: true });
        writeFileSync("/workspace/work/amina-release/confirmation.eml", messages[0]);
        start = previous;
      } finally {
        serverConfig.transport = transport;
        serverConfig.from = from;
        mail.mockResolvedValue("SMTP mocked");
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
    it("replays an existing booking even if the service was subsequently hidden", async () => {
      const rows = await prisma.$queryRaw<
        { key: string }[]
      >`SELECT key FROM "AminaManualRequest" WHERE "ownerId"=${ownerId} AND status='UNKNOWN'`;
      await prisma.eventType.update({ where: { id: eventId }, data: { hidden: true } });
      expect((await POST(request("manual-bookings", body(), rows[0].key))).status).toBe(200);
    });
  });
