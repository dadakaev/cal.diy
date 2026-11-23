import type { PrismaClient } from "@calcom/prisma";
import { ErrorCode } from "./errorCodes";
import { ErrorWithCode } from "./errors";

export const studioDefaultAvailability = () => ({
  days: [1, 2, 3, 4, 5],
  startTime: new Date("1970-01-01T08:00:00.000Z"),
  endTime: new Date("1970-01-01T18:00:00.000Z"),
});

export async function studioServiceSchedule(
  prisma: PrismaClient,
  userId: number,
  requestedId?: number | null
) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { defaultScheduleId: true, timeZone: true },
  });
  const id = requestedId ?? user.defaultScheduleId;
  const selected = id
    ? await prisma.schedule.findFirst({
        where: { id, userId },
        select: { id: true, name: true, timeZone: true, availability: true },
      })
    : null;
  if (requestedId && !selected) throw new ErrorWithCode(ErrorCode.Forbidden, "Schedule not available");
  // Empty custom plans and date-specific schedules can be deliberate closures.
  if (selected && (selected.availability.length > 0 || selected.id !== user.defaultScheduleId))
    return selected.id;
  const name = `${selected?.name ?? "Studio"} · 08:00–18:00`;
  const timeZone = selected?.timeZone ?? user.timeZone;
  const defaults = studioDefaultAvailability();
  const candidates = await prisma.schedule.findMany({
    where: { userId, name, timeZone },
    select: { id: true, availability: true },
    orderBy: { id: "asc" },
  });
  if (candidates[0]) return candidates[0].id;
  // Attach the fallback only to the new service; never reopen existing services via a changed default.
  const schedule = await prisma.schedule.create({
    data: { userId, name, timeZone, availability: { create: defaults } },
    select: { id: true },
  });
  return schedule.id;
}
