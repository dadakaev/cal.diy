import { z } from "zod";

const zoned = z.string().datetime({ offset: true });
export const manualBookingInput = z
  .object({
    eventTypeId: z.number().int().positive(),
    start: zoned,
    timeZone: z.string().min(1).max(100),
    language: z.enum(["de", "en", "es", "fr", "it", "ru"]).default("de"),
    paymentMode: z.literal("studio"),
    customer: z
      .object({
        name: z.string().trim().min(1).max(200),
        email: z.string().trim().email().max(254),
        phone: z.string().trim().max(50).optional(),
      })
      .strict(),
    notes: z.string().max(2000).optional(),
    answers: z
      .record(z.union([z.string().max(2000), z.boolean(), z.array(z.string().max(300)).max(20)]))
      .default({}),
  })
  .strict();
export const manualBookingQuery = z.union([
  z.object({}).strict(),
  z
    .object({
      eventTypeId: z.coerce.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .strict(),
]);
export const manualBookingResponse = z.object({
  booking: z.object({
    id: z.number().int(),
    uid: z.string(),
    status: z.literal("ACCEPTED"),
    start: zoned,
    end: zoned,
  }),
  payment: z.object({
    mode: z.literal("studio"),
    totalMinor: z.number().int().nonnegative(),
    paidMinor: z.number().int().nonnegative(),
    currency: z.string(),
    url: z.null(),
  }),
  confirmation: z.object({ status: z.enum(["sent", "unknown"]), meaning: z.literal("smtp_acceptance") }),
  replayed: z.boolean(),
});

export const manualServicesResponse = z.object({
  services: z.array(
    z.object({
      id: z.number().int().positive(),
      title: z.string(),
      minutes: z.number().int().positive(),
      price: z.object({ amountMinor: z.number().int().nonnegative(), currency: z.string() }).nullable(),
      bookingFields: z.array(z.never()),
      manuallyBookable: z.boolean(),
      phoneRequired: z.boolean(),
      notesRequired: z.boolean(),
      reason: z.string().nullable(),
    })
  ),
  timeZone: z.string(),
  checked_at: zoned,
});
export const manualSlotsResponse = z.object({
  eventTypeId: z.number().int().positive(),
  timeZone: z.string(),
  slots: z.array(z.object({ start: zoned, end: zoned })),
  checked_at: zoned,
});
