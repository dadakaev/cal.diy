import { getPaymentAppData } from "@calcom/app-store/_utils/payments/getPaymentAppData";
import dayjs from "@calcom/dayjs";
import { getAvailableSlotsService } from "@calcom/features/di/containers/AvailableSlots";
import { isStudioServiceDraft } from "@calcom/lib/studioServiceDraft";
import prisma from "@calcom/prisma";
import { EventTypeMetaDataSchema } from "@calcom/prisma/zod-utils";
import type { AminaOwner } from "./aminaAuth";
import { AminaError } from "./aminaAuth";

const select = {
  id: true,
  userId: true,
  teamId: true,
  title: true,
  slug: true,
  length: true,
  price: true,
  currency: true,
  metadata: true,
  bookingFields: true,
  locations: true,
  hidden: true,
  seatsPerTimeSlot: true,
  recurringEvent: true,
  schedulingType: true,
} as const;
export async function aminaService(owner: AminaOwner, id: number) {
  const event = await prisma.eventType.findFirst({
    where: { id, userId: owner.id, teamId: null, hidden: false },
    select,
  });
  if (
    !event ||
    isStudioServiceDraft(event.metadata) ||
    event.seatsPerTimeSlot ||
    event.schedulingType ||
    event.recurringEvent
  )
    throw new AminaError(404, "service_unavailable");
  const locations = Array.isArray(event.locations) ? event.locations : [];
  const location = locations.length === 1 ? locations[0] : null;
  if (
    !location ||
    typeof location !== "object" ||
    Array.isArray(location) ||
    location.type !== "inPerson" ||
    typeof location.address !== "string"
  )
    throw new AminaError(422, "unsupported_service");
  const metadata = EventTypeMetaDataSchema.parse(event.metadata);
  const payment = getPaymentAppData({ ...event, metadata });
  const display = metadata?.serviceDisplayPrice;
  const price = payment.enabled
    ? { amountMinor: payment.price, currency: payment.currency.toUpperCase() }
    : display?.enabled
      ? { amountMinor: display.amountMinor, currency: display.currency.toUpperCase() }
      : null;
  const fields = Array.isArray(event.bookingFields) ? event.bookingFields : [];
  const unsupported = fields.some(
    (f) =>
      f &&
      typeof f === "object" &&
      !Array.isArray(f) &&
      f.required === true &&
      !["name", "email", "attendeePhoneNumber", "notes", "location"].includes(String(f.name))
  );
  if (unsupported) throw new AminaError(422, "unsupported_required_fields");
  if (!price) throw new AminaError(422, "price_not_configured");
  const required = (name: string) =>
    fields.some(
      (f) => f && typeof f === "object" && !Array.isArray(f) && f.name === name && f.required === true
    );
  return {
    ...event,
    metadata,
    priceInfo: price,
    address: location.address,
    phoneRequired: required("attendeePhoneNumber"),
    notesRequired: required("notes"),
  };
}
export async function aminaServices(owner: AminaOwner) {
  const events = await prisma.eventType.findMany({
    where: { userId: owner.id, teamId: null, hidden: false },
    select: { id: true, title: true, length: true },
    orderBy: { id: "asc" },
  });
  const services = [];
  for (const event of events) {
    try {
      const s = await aminaService(owner, event.id);
      services.push({
        id: s.id,
        title: s.title,
        minutes: s.length,
        price: s.priceInfo,
        bookingFields: [],
        manuallyBookable: true,
        phoneRequired: s.phoneRequired,
        notesRequired: s.notesRequired,
        reason: null,
      });
    } catch (e) {
      if (!(e instanceof AminaError)) throw e;
      services.push({
        id: event.id,
        title: event.title,
        minutes: event.length,
        price: null,
        bookingFields: [],
        manuallyBookable: false,
        phoneRequired: false,
        notesRequired: false,
        reason: e.message,
      });
    }
  }
  return { services, timeZone: owner.timeZone, checked_at: new Date().toISOString() };
}
export async function aminaSlots(owner: AminaOwner, eventTypeId: number, date: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !dayjs(date).isValid() ||
    dayjs(date).format("YYYY-MM-DD") !== date
  )
    throw new AminaError(400, "invalid_date");
  const event = await aminaService(owner, eventTypeId);
  const start = dayjs.tz(date, owner.timeZone).startOf("day"),
    end = dayjs.tz(date, owner.timeZone).endOf("day");
  const result = await getAvailableSlotsService().getAvailableSlots({
    ctx: {},
    input: {
      eventTypeId,
      eventTypeSlug: event.slug,
      usernameList: [owner.username!],
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      timeZone: owner.timeZone,
      isTeamEvent: false,
      _bypassCalendarBusyTimes: false,
      _silentCalendarFailures: false,
    },
  });
  const slots = Object.values(result.slots)
    .flat()
    .map((s) => ({
      start: new Date(s.time).toISOString(),
      end: new Date(new Date(s.time).getTime() + event.length * 60000).toISOString(),
    }));
  return { eventTypeId, timeZone: owner.timeZone, slots, checked_at: new Date().toISOString() };
}
