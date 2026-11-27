import dayjs from "@calcom/dayjs";
import { getRegularBookingService } from "@calcom/features/bookings/di/RegularBookingService.container";
import { getAvailableSlotsService } from "@calcom/features/di/containers/AvailableSlots";
import prisma from "@calcom/prisma";
import { AminaError, type AminaOwner } from "./aminaAuth";

async function original(owner: AminaOwner, id: number) {
  const b = await prisma.booking.findFirst({
    where: { id, userId: owner.id },
    include: { attendees: true, eventType: true },
  });
  if (
    !b?.eventType ||
    b.eventType.teamId ||
    b.eventType.schedulingType ||
    b.recurringEventId ||
    b.eventType.seatsPerTimeSlot ||
    b.attendees.length !== 1
  )
    throw new AminaError(422, "unsupported_reschedule");
  return b;
}
export async function aminaRescheduleSlots(owner: AminaOwner, id: number, date: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !dayjs(date).isValid() ||
    dayjs(date).format("YYYY-MM-DD") !== date
  )
    throw new AminaError(400, "invalid_date");
  const b = await original(owner, id),
    event = b.eventType!;
  const result = await getAvailableSlotsService().getAvailableSlots({
    ctx: {},
    input: {
      eventTypeId: event.id,
      eventTypeSlug: event.slug,
      usernameList: [owner.username!],
      startTime: dayjs.tz(date, owner.timeZone).startOf("day").toISOString(),
      endTime: dayjs.tz(date, owner.timeZone).endOf("day").toISOString(),
      timeZone: owner.timeZone,
      isTeamEvent: false,
      rescheduleUid: b.uid,
      _bypassCalendarBusyTimes: false,
      _silentCalendarFailures: false,
    },
  });
  const slots = Object.values(result.slots)
    .flat()
    .map((s) => ({
      start: new Date(s.time).toISOString(),
      end: new Date(new Date(s.time).getTime() + event.length * 60000).toISOString(),
    }))
    .filter((s) => s.start !== b.startTime.toISOString());
  return { bookingId: id, timeZone: owner.timeZone, slots, checked_at: new Date().toISOString() };
}
export async function aminaReschedule(owner: AminaOwner, id: number, start: string, reason: string) {
  const b = await original(owner, id),
    event = b.eventType!;
  const available = await aminaRescheduleSlots(
    owner,
    id,
    dayjs(start).tz(owner.timeZone).format("YYYY-MM-DD")
  );
  const slot = available.slots.find((s) => s.start === new Date(start).toISOString());
  if (!slot) throw new AminaError(409, "slot_unavailable");
  const attendee = b.attendees[0];
  if (!attendee) throw new AminaError(422, "missing_attendee");
  const previous =
    b.responses && typeof b.responses === "object" && !Array.isArray(b.responses) ? b.responses : {};
  const data = {
    eventTypeId: event.id,
    eventTypeSlug: event.slug,
    user: owner.username!,
    start: slot.start,
    end: slot.end,
    timeZone: attendee.timeZone || owner.timeZone,
    language: attendee.locale || "de",
    metadata: {},
    rescheduleUid: b.uid,
    rescheduleReason: reason,
    responses: {
      ...previous,
      name: attendee.name,
      email: attendee.email,
      ...(attendee.phoneNumber ? { attendeePhoneNumber: attendee.phoneNumber } : {}),
      location: previous.location || { value: b.location || "", optionValue: "" },
    },
    noEmail: false,
    dub_id: null,
  };
  const result = await getRegularBookingService().createBooking({
    bookingMeta: { userId: owner.id },
    bookingData: data as Parameters<
      ReturnType<typeof getRegularBookingService>["createBooking"]
    >[0]["bookingData"],
  });
  const next = await prisma.booking.findFirst({
    where: { uid: result.uid, userId: owner.id },
    select: { id: true, status: true, startTime: true },
  });
  if (!next || next.status !== "ACCEPTED" || next.startTime.toISOString() !== slot.start)
    throw new AminaError(409, "reschedule_not_confirmed");
  return next.id;
}
