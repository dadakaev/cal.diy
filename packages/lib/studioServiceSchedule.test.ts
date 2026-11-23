import type { PrismaClient } from "@calcom/prisma";
import { describe, expect, it, vi } from "vitest";
import { ErrorCode } from "./errorCodes";
import { studioDefaultAvailability, studioServiceSchedule } from "./studioServiceSchedule";

function fixture(availability: unknown[] = [], selectedId = 10) {
  const p = {
    user: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ defaultScheduleId: 10, timeZone: "Europe/Vienna" }),
      update: vi.fn(),
    },
    schedule: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ id: selectedId, name: "Studiozeiten", timeZone: "Europe/Vienna", availability }),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 20 }),
      update: vi.fn(),
    },
  };
  return { p, db: p as unknown as PrismaClient };
}
describe("new service standard hours", () => {
  it("preserves configured standard hours", async () => {
    const { p, db } = fixture([{ days: [2], startTime: new Date(), endTime: new Date() }]);
    expect(await studioServiceSchedule(db, 1)).toBe(10);
    expect(p.schedule.create).not.toHaveBeenCalled();
  });
  it("creates a separate weekday fallback without changing existing defaults", async () => {
    const { p, db } = fixture();
    expect(await studioServiceSchedule(db, 1, 10)).toBe(20);
    expect(p.schedule.create).toHaveBeenCalledWith({
      data: {
        userId: 1,
        name: "Studiozeiten · 08:00–18:00",
        timeZone: "Europe/Vienna",
        availability: { create: studioDefaultAvailability() },
      },
      select: { id: true },
    });
    expect(p.user.update).not.toHaveBeenCalled();
    expect(p.schedule.update).not.toHaveBeenCalled();
  });
  it("reuses the generated fallback", async () => {
    const { p, db } = fixture();
    p.schedule.findMany.mockResolvedValue([
      { id: 21, availability: [{ ...studioDefaultAvailability(), date: null }] },
    ]);
    expect(await studioServiceSchedule(db, 1, 10)).toBe(21);
    expect(p.schedule.create).not.toHaveBeenCalled();
  });
  it("keeps later edits to the fallback schedule", async () => {
    const { p, db } = fixture();
    p.schedule.findMany.mockResolvedValue([{ id: 21, availability: [] }]);
    expect(await studioServiceSchedule(db, 1, 10)).toBe(21);
    expect(p.schedule.create).not.toHaveBeenCalled();
  });
  it("preserves explicit empty custom plans", async () => {
    const { p, db } = fixture([], 12);
    expect(await studioServiceSchedule(db, 1, 12)).toBe(12);
    expect(p.schedule.create).not.toHaveBeenCalled();
  });
  it("preserves date exceptions including closures", async () => {
    const { p, db } = fixture([{ date: new Date(), days: [] }]);
    expect(await studioServiceSchedule(db, 1, 10)).toBe(10);
    expect(p.schedule.create).not.toHaveBeenCalled();
  });
  it("rejects a schedule not owned by the caller", async () => {
    const { p, db } = fixture();
    p.schedule.findFirst.mockResolvedValue(null);
    await expect(studioServiceSchedule(db, 1, 99)).rejects.toMatchObject({ code: ErrorCode.Forbidden });
    expect(p.schedule.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 99, userId: 1 } })
    );
    expect(p.schedule.create).not.toHaveBeenCalled();
  });
});
