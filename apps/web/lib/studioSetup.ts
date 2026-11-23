import { createHash } from "node:crypto";
import { ErrorCode } from "@calcom/lib/errorCodes";
import { ErrorWithCode } from "@calcom/lib/errors";
import prisma from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";
import { z } from "zod";

const progressSchema = z.object({
  required: z.boolean().default(false),
  hoursReviewed: z.boolean().default(false),
  hoursRevision: z.string().optional(),
  published: z.boolean().default(false),
});
const metadataSchema = z
  .object({ defaultInPersonAddress: z.string().optional(), studioSetup: progressSchema.optional() })
  .passthrough();
const selectUser = {
  id: true,
  locked: true,
  name: true,
  bio: true,
  avatarUrl: true,
  username: true,
  timeZone: true,
  defaultScheduleId: true,
  metadata: true,
} as const;
const hasHours = (rows: { days: number[]; date: Date | null; startTime: Date; endTime: Date }[]) =>
  rows.some(
    (row) =>
      (row.date !== null || row.days.some((day) => day >= 0 && day <= 6)) &&
      row.endTime.getTime() > row.startTime.getTime()
  );

export async function studioSetupStatus(
  userId: number,
  db: Pick<Prisma.TransactionClient, "user" | "schedule" | "eventType"> = prisma
) {
  const user = await db.user.findUnique({ where: { id: userId }, select: selectUser });
  if (!user || user.locked) throw new ErrorWithCode(ErrorCode.Forbidden, "signin_required");
  const metadata = metadataSchema.parse(user.metadata ?? {});
  const progress = progressSchema.parse(metadata.studioSetup ?? {});
  const [schedule, services] = await Promise.all([
    user.defaultScheduleId
      ? db.schedule.findFirst({
          where: { id: user.defaultScheduleId, userId },
          select: {
            id: true,
            name: true,
            timeZone: true,
            availability: {
              orderBy: { id: "asc" },
              select: { days: true, date: true, startTime: true, endTime: true },
            },
          },
        })
      : null,
    db.eventType.findMany({
      where: { userId, teamId: null },
      select: {
        id: true,
        title: true,
        slug: true,
        hidden: true,
        length: true,
        description: true,
        locations: true,
        metadata: true,
        price: true,
        currency: true,
        bookingFields: true,
        lockedTimeZone: true,
        lockTimeZoneToggleOnBookingPage: true,
        schedule: {
          select: {
            timeZone: true,
            availability: {
              orderBy: { id: "asc" },
              select: { days: true, date: true, startTime: true, endTime: true },
            },
          },
        },
      },
      orderBy: { id: "desc" },
    }),
  ]);
  const profileComplete = !!user.name?.trim() && !!user.username;
  const hoursComplete = !!schedule && hasHours(schedule.availability);
  const items = services.map((service) => ({
    id: service.id,
    title: service.title,
    slug: service.slug,
    hidden: service.hidden,
    ready:
      service.length > 0 &&
      !!service.title.trim() &&
      hasHours(service.schedule?.availability ?? schedule?.availability ?? []),
  }));
  const hours = (schedule?.availability ?? [])
    .filter((row) => row.date === null)
    .map((row) => ({
      days: row.days.filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b),
      start: row.startTime.toISOString().slice(11, 16),
      end: row.endTime.toISOString().slice(11, 16),
    }));
  const hoursRevision = createHash("sha256")
    .update(
      JSON.stringify({
        id: schedule?.id,
        zone: schedule?.timeZone ?? user.timeZone,
        availability: schedule?.availability,
        hours,
      })
    )
    .digest("hex");
  const revision = createHash("sha256")
    .update(
      JSON.stringify({
        profile: {
          name: user.name,
          username: user.username,
          bio: user.bio,
          avatarUrl: user.avatarUrl,
          landingPage: metadata.landingPage,
        },
        profileComplete,
        hoursRevision,
        services,
      })
    )
    .digest("hex");
  return {
    revision,
    hoursRevision,
    hours,
    required: progress.required && !progress.published,
    profileComplete,
    hoursComplete,
    hoursReviewed: progress.hoursReviewed && progress.hoursRevision === hoursRevision,
    serviceComplete: items.some((s) => s.ready),
    published: items.some((s) => s.ready && !s.hidden),
    username: user.username,
    timeZone: schedule?.timeZone ?? user.timeZone,
    scheduleId: schedule?.id ?? null,
    services: items,
  };
}

export const setupActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm-hours"), revision: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z
    .object({
      action: z.literal("publish"),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      serviceIds: z.array(z.number().int().positive()).min(1).max(100),
    })
    .strict(),
]);
export async function saveStudioSetup(userId: number, input: z.infer<typeof setupActionSchema>) {
  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const status = await studioSetupStatus(userId, tx);
      if (status.revision !== input.revision) throw new ErrorWithCode(ErrorCode.BadRequest, "setup_changed");
      if (!status.hoursComplete || (input.action === "publish" && !status.profileComplete))
        throw new ErrorWithCode(ErrorCode.BadRequest, "setup_incomplete");
      if (
        input.action === "publish" &&
        (!status.hoursReviewed ||
          input.serviceIds.some((id) => !status.services.some((s) => s.id === id && s.ready)))
      )
        throw new ErrorWithCode(ErrorCode.BadRequest, "setup_incomplete");

      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { metadata: true, locked: true },
      });
      if (user.locked) throw new ErrorWithCode(ErrorCode.Forbidden, "signin_required");
      const metadata = metadataSchema.parse(user.metadata ?? {});
      const progress = progressSchema.parse(metadata.studioSetup ?? {});
      if (input.action === "publish") {
        const services = await tx.eventType.findMany({
          where: { id: { in: input.serviceIds }, userId, teamId: null },
          select: { id: true, metadata: true },
        });
        if (services.length !== new Set(input.serviceIds).size)
          throw new ErrorWithCode(ErrorCode.Forbidden, "setup_service_unavailable");
        for (const service of services) {
          await tx.eventType.updateMany({
            where: { id: service.id, userId, teamId: null },
            data: {
              hidden: false,
              metadata: { ...((service.metadata ?? {}) as Prisma.InputJsonObject), studioDraft: false },
            },
          });
        }
      }
      await tx.user.update({
        where: { id: userId },
        data: {
          metadata: {
            ...metadata,
            studioSetup: {
              ...progress,
              hoursReviewed: true,
              hoursRevision: status.hoursRevision,
              published: input.action === "publish" || progress.published,
            },
          } as Prisma.InputJsonObject,
        },
        select: { id: true },
      });
    },
    { isolationLevel: "Serializable" }
  );
  return studioSetupStatus(userId);
}
