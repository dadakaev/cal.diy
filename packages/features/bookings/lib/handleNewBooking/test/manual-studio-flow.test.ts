import prismaMock from "@calcom/testing/lib/__mocks__/prisma";
import {
  createBookingScenario,
  getOrganizer,
  getScenarioData,
  getStripeAppCredential,
  mockPaymentApp,
  TestData,
} from "@calcom/testing/lib/bookingScenario/bookingScenario";
import { writeFileSync } from "node:fs";
import { createServer } from "node:net";
import process from "node:process";
import { bookingBalance } from "@calcom/app-store/stripepayment/lib/bookingBalance";
import BaseEmail from "@calcom/emails/templates/_base-email";
import { serverConfig } from "@calcom/lib/serverConfig";
import { getMockRequestDataForBooking } from "@calcom/testing/lib/bookingScenario/getMockRequestDataForBooking";
import { setupAndTeardown } from "@calcom/testing/lib/bookingScenario/setupAndTeardown";
import { describe, expect, it, vi } from "vitest";
import { getNewBookingHandler } from "./getNewBookingHandler";

describe("manual Studio booking with actual SMTP delivery", () => {
  setupAndTeardown();
  it("confirms a paid service, sends confirmation over SMTP and keeps the amount open", async () => {
    const messages: string[] = [];
    const smtp = createServer((socket) => {
      socket.write("220 localhost test SMTP\r\n");
      let buffer = "",
        data = false,
        message = "";
      socket.on("data", (chunk) => {
        buffer += chunk.toString();
        let index;
        while ((index = buffer.indexOf("\r\n")) >= 0) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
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
          } else if (line === "QUIT") {
            socket.end("221 bye\r\n");
          } else socket.write("250 OK\r\n");
        }
      });
    });
    await new Promise<void>((resolve) => smtp.listen(0, "127.0.0.1", resolve));
    const address = smtp.address();
    if (!address || typeof address === "string") throw new Error("SMTP unavailable");
    const transport = serverConfig.transport,
      from = serverConfig.from;
    serverConfig.transport = { host: "127.0.0.1", port: address.port, secure: false };
    serverConfig.from = "studio@example.test";
    const send = BaseEmail.prototype.sendEmail;
    const spy = vi.spyOn(BaseEmail.prototype, "sendEmail").mockImplementation(async function (
      this: BaseEmail,
      options
    ) {
      const previous = process.env.INTEGRATION_TEST_MODE;
      process.env.INTEGRATION_TEST_MODE = "false";
      try {
        return await send.call(this, { ...options, throwOnError: true });
      } finally {
        process.env.INTEGRATION_TEST_MODE = previous;
      }
    });
    try {
      const organizer = getOrganizer({
        id: 101,
        name: "Test Studio",
        email: "owner@example.test",
        schedules: [TestData.schedules.IstWorkHours],
        credentials: [getStripeAppCredential()],
      });
      await createBookingScenario(
        getScenarioData({
          organizer,
          apps: [TestData.apps["stripe-payment"]],
          eventTypes: [
            {
              id: 1,
              userId: 101,
              title: "Manual appointment",
              currency: "eur",
              length: 30,
              requiresConfirmation: true,
              locations: [{ type: "inPerson", address: "Test Studio" }],
              metadata: { apps: { stripe: { price: 10000, enabled: true, currency: "eur" } } },
              users: [{ id: 101 }],
            },
          ],
        })
      );
      mockPaymentApp({ metadataLookupKey: "stripe", appStoreLookupKey: "stripepayment" });
      const input = getMockRequestDataForBooking({
        data: {
          eventTypeId: 1,
          metadata: { studioPaymentMode: "studio" },
          responses: {
            name: "Test Customer",
            email: "customer@example.test",
            location: { optionValue: "", value: "Test Studio" },
          },
        },
      });
      const result = await getNewBookingHandler()({ userId: 101, bookingData: input });
      const booking = await prismaMock.booking.findUniqueOrThrow({ where: { uid: result.uid } });
      expect(booking.status).toBe("ACCEPTED");
      expect(booking.paid).toBe(false);
      expect(result.paymentUid).toBeFalsy();
      expect(await prismaMock.payment.count({ where: { bookingId: booking.id } })).toBe(0);
      const metadata = booking.metadata as Record<string, string>;
      expect(JSON.parse(metadata.studioManualPayment)).toMatchObject({
        total: 10000,
        paid: 0,
        currency: "eur",
        actorId: 101,
      });
      const customer = messages.filter((m) => /^To:.*customer@example.test/m.test(m));
      expect(customer).toHaveLength(1);
      expect(customer[0]).toContain("Test Customer");
      expect(customer[0]).not.toContain("/payment/");
      expect(customer[0]).toContain("text/calendar");
      expect(customer[0]).toContain("STATUS:CONFIRMED");
      writeFileSync("/workspace/manual-confirmation-test.eml", customer[0]);
      const open = await bookingBalance(result.uid!, 101);
      expect(open).toMatchObject({ total: 10000, paid: 0, remaining: 10000, link: null });
      expect(await bookingBalance(result.uid!, 101, "studio")).toMatchObject({
        paid: 10000,
        remaining: 0,
        studio: true,
      });
      expect(await bookingBalance(result.uid!, 101, "studio")).toMatchObject({ paid: 10000, remaining: 0 });
    } finally {
      spy.mockRestore();
      serverConfig.transport = transport;
      serverConfig.from = from;
      await new Promise<void>((resolve) => smtp.close(() => resolve()));
    }
  }, 60000);
  it("keeps public bookings payment-required and rejects a forged studio override", async () => {
    const organizer = getOrganizer({
      id: 101,
      name: "Test Studio",
      email: "owner@example.test",
      schedules: [TestData.schedules.IstWorkHours],
      credentials: [getStripeAppCredential()],
    });
    await createBookingScenario(
      getScenarioData({
        organizer,
        apps: [TestData.apps["stripe-payment"]],
        eventTypes: [
          {
            id: 1,
            userId: 101,
            title: "Online appointment",
            currency: "eur",
            length: 30,
            requiresConfirmation: false,
            locations: [{ type: "inPerson", address: "Test Studio" }],
            metadata: { apps: { stripe: { price: 10000, enabled: true, currency: "eur" } } },
            users: [{ id: 101 }],
          },
        ],
      })
    );
    mockPaymentApp({ metadataLookupKey: "stripe", appStoreLookupKey: "stripepayment" });
    const input = getMockRequestDataForBooking({
      data: {
        eventTypeId: 1,
        responses: {
          name: "Public Customer",
          email: "public@example.test",
          location: { optionValue: "", value: "Test Studio" },
        },
      },
    });
    await expect(
      getNewBookingHandler()({ bookingData: { ...input, metadata: { studioPaymentMode: "studio" } } })
    ).rejects.toThrow("manual_payment_forbidden");
    const result = await getNewBookingHandler()({ bookingData: input });
    expect(result.paymentUid).toBeTruthy();
    expect((await prismaMock.booking.findUniqueOrThrow({ where: { uid: result.uid } })).status).toBe(
      "PENDING"
    );
  }, 60000);
});
