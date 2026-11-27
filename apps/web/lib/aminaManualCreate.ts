import { createHash } from "node:crypto";
import dayjs from "@calcom/dayjs";
import AttendeeScheduledEmail from "@calcom/emails/templates/attendee-scheduled-email";
import { getRegularBookingService } from "@calcom/features/bookings/di/RegularBookingService.container";
import { getTranslation } from "@calcom/i18n/server";
import prisma from "@calcom/prisma";
import { z } from "zod";
import type { manualBookingInput } from "./amina-manual-contract";
import type { AminaOwner } from "./aminaAuth";
import { AminaError } from "./aminaAuth";
import { aminaService, aminaSlots } from "./aminaManualRead";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
type Receipt = { hash: string; correlation: string; status: string; bookingUid: string | null };
export async function createAminaBooking(
  owner: AminaOwner,
  key: string,
  input: z.infer<typeof manualBookingInput>
) {
  key = z.string().uuid().parse(key).toLowerCase();
  try {
    new Intl.DateTimeFormat("en", { timeZone: input.timeZone });
  } catch {
    throw new AminaError(400, "invalid_timezone");
  }
  if (Object.keys(input.answers).length) throw new AminaError(422, "unsupported_required_fields");
  const requestHash = hash(
    JSON.stringify({ ...input, answers: {}, start: new Date(input.start).toISOString() })
  );
  const correlation = hash(`${owner.id}:${key}`);
  let attempted = false;
  const existing = await prisma.$queryRaw<
    Receipt[]
  >`SELECT hash,correlation,status,"bookingUid" FROM "AminaManualRequest" WHERE "ownerId"=${owner.id} AND key=${key}::uuid`;
  if (existing[0] && existing[0].hash !== requestHash) throw new AminaError(409, "idempotency_conflict");
  let replayed = !!existing[0];
  if (existing[0]?.status === "FAILED") throw new AminaError(503, "booking_not_created");
  if (!existing[0]) {
    const event = await aminaService(owner, input.eventTypeId),
      end = new Date(new Date(input.start).getTime() + event.length * 60000);
    if (
      (event.phoneRequired && !input.customer.phone?.trim()) ||
      (event.notesRequired && !input.notes?.trim())
    )
      throw new AminaError(422, "required_answers_missing");
    const slots = await aminaSlots(
      owner,
      event.id,
      dayjs(input.start).tz(owner.timeZone).format("YYYY-MM-DD")
    );
    if (!slots.slots.some((s) => s.start === new Date(input.start).toISOString()))
      throw new AminaError(409, "slot_unavailable");
    const claimed = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${owner.id} FOR UPDATE`;
      const previous = await tx.$queryRaw<
        Receipt[]
      >`SELECT hash,correlation,status,"bookingUid" FROM "AminaManualRequest" WHERE "ownerId"=${owner.id} AND key=${key}::uuid`;
      if (previous.length) {
        if (previous[0].hash !== requestHash) throw new AminaError(409, "idempotency_conflict");
        return false;
      }
      const busy = await tx.$queryRaw<
        { key: string }[]
      >`SELECT key FROM "AminaManualRequest" WHERE "ownerId"=${owner.id} AND status='PROCESSING' AND start < ${end} AND "end" > ${new Date(input.start)}`;
      if (busy.length) throw new AminaError(409, "booking_in_progress");
      await tx.$executeRaw`INSERT INTO "AminaManualRequest" ("ownerId",key,hash,correlation,status,start,"end") VALUES (${owner.id},${key}::uuid,${requestHash},${correlation},'PROCESSING',${new Date(input.start)},${end})`;
      return true;
    });
    replayed = !claimed;
    if (claimed) {
      attempted = true;
      try {
        const bookingData = {
          eventTypeId: event.id,
          eventTypeSlug: event.slug,
          user: owner.username!,
          start: input.start,
          end: end.toISOString(),
          timeZone: input.timeZone,
          language: input.language,
          metadata: { studioPaymentMode: "studio", aminaRequestId: correlation },
          responses: {
            name: input.customer.name,
            email: input.customer.email,
            ...(input.customer.phone ? { attendeePhoneNumber: input.customer.phone } : {}),
            ...(input.notes ? { notes: input.notes } : {}),
            location: { value: event.address, optionValue: "" },
          },
          hasHashedBookingLink: false,
          noEmail: true,
          dub_id: null,
        };
        await getRegularBookingService().createBooking({
          bookingMeta: { userId: owner.id, aminaManagedConfirmation: true },
          bookingData,
        });
      } catch {
        /* Reconcile a committed booking before deciding whether creation failed. */
      }
    }
  }
  const booking = await prisma.booking.findFirst({
    where: { userId: owner.id, metadata: { path: ["aminaRequestId"], equals: correlation } },
    select: {
      id: true,
      uid: true,
      title: true,
      startTime: true,
      endTime: true,
      status: true,
      metadata: true,
      location: true,
      description: true,
      attendees: { select: { name: true, email: true, timeZone: true, locale: true } },
    },
  });
  if (!booking) {
    if (attempted) {
      await prisma.$executeRaw`UPDATE "AminaManualRequest" SET status='FAILED' WHERE "ownerId"=${owner.id} AND key=${key}::uuid`;
      throw new AminaError(503, "booking_not_created");
    }
    throw new AminaError(409, "booking_in_progress");
  }
  if (booking.status !== "ACCEPTED") throw new AminaError(409, "booking_not_confirmed");
  await prisma.$executeRaw`UPDATE "AminaManualRequest" SET "bookingUid"=${booking.uid},status=CASE WHEN status='PROCESSING' THEN 'BOOKED' ELSE status END WHERE "ownerId"=${owner.id} AND key=${key}::uuid`;
  const sendClaim = await prisma.$queryRaw<
    Receipt[]
  >`UPDATE "AminaManualRequest" SET status='SENDING' WHERE "ownerId"=${owner.id} AND key=${key}::uuid AND status='BOOKED' RETURNING status`;
  if (sendClaim.length) {
    let sent = false;
    try {
      const customer = booking.attendees.find(
        (a) => a.email.toLowerCase() === input.customer.email.toLowerCase()
      );
      if (!customer) throw new Error("Recipient unavailable");
      const attendee = {
        ...customer,
        language: { locale: input.language, translate: await getTranslation(input.language, "common") },
      };
      await new AttendeeScheduledEmail(
        {
          type: booking.title,
          title: booking.title,
          startTime: booking.startTime.toISOString(),
          endTime: booking.endTime.toISOString(),
          location: booking.location,
          description: booking.description,
          uid: booking.uid,
          organizer: {
            id: owner.id,
            name: owner.name || owner.username!,
            email: owner.email,
            timeZone: owner.timeZone,
            language: {
              locale: owner.locale || "de",
              translate: await getTranslation(owner.locale || "de", "common"),
            },
          },
          attendees: [attendee],
        },
        attendee,
        false
      ).sendEmail({ throwOnError: true });
      sent = true;
    } catch {
      sent = false;
    }
    await prisma.$executeRaw`UPDATE "AminaManualRequest" SET status=${sent ? "SENT" : "UNKNOWN"} WHERE "ownerId"=${owner.id} AND key=${key}::uuid`;
  }
  const rows = await prisma.$queryRaw<
    Receipt[]
  >`SELECT hash,correlation,status,"bookingUid" FROM "AminaManualRequest" WHERE "ownerId"=${owner.id} AND key=${key}::uuid`;
  const metadata = booking.metadata as Record<string, string>;
  const payment = z
    .object({
      total: z.number().int().nonnegative(),
      paid: z.number().int().nonnegative(),
      currency: z.string(),
    })
    .parse(JSON.parse(metadata.studioManualPayment));
  return {
    booking: {
      id: booking.id,
      uid: booking.uid,
      status: "ACCEPTED" as const,
      start: booking.startTime.toISOString(),
      end: booking.endTime.toISOString(),
    },
    payment: {
      mode: "studio" as const,
      totalMinor: payment.total,
      paidMinor: payment.paid,
      currency: payment.currency.toUpperCase(),
      url: null,
    },
    confirmation: {
      status: rows[0]?.status === "SENT" ? ("sent" as const) : ("unknown" as const),
      meaning: "smtp_acceptance" as const,
    },
    replayed,
  };
}
