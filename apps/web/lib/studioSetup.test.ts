import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
  schedule: { findFirst: vi.fn() },
  eventType: { findMany: vi.fn(), updateMany: vi.fn() },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));
vi.mock("@calcom/prisma", () => ({ default: db }));

import { saveStudioSetup, setupActionSchema, studioSetupStatus } from "./studioSetup";

const hours = [
  {
    days: [1, 2, 3, 4, 5],
    date: null,
    startTime: new Date("1970-01-01T08:00:00Z"),
    endTime: new Date("1970-01-01T18:00:00Z"),
  },
];
let metadata: Record<string, unknown>;
beforeEach(() => {
  vi.resetAllMocks();
  metadata = {
    defaultInPersonAddress: "Demo street 1",
    studioSetup: { required: true, hoursReviewed: false, published: false },
    custom: { preserve: true },
  };
  db.user.findUnique.mockImplementation(async () => ({
    id: 1,
    locked: false,
    name: "Demo",
    username: "demo",
    timeZone: "Europe/Vienna",
    defaultScheduleId: 10,
    metadata,
  }));
  db.user.findUniqueOrThrow.mockImplementation(async () => ({ metadata, locked: false }));
  db.user.update.mockImplementation(async (args) => {
    metadata = args.data.metadata;
    return { id: 1 };
  });
  db.schedule.findFirst.mockResolvedValue({
    id: 10,
    name: "Studio",
    timeZone: "Europe/Vienna",
    availability: hours,
  });
  db.eventType.findMany.mockResolvedValue([
    { id: 20, title: "Facial", slug: "facial", length: 60, hidden: true, schedule: { availability: hours } },
  ]);
  db.$transaction.mockImplementation(async (callback) => callback(db));
});
describe("studio setup publishing", () => {
  it("returns real weekday hours and a draft state", async () => {
    const status = await studioSetupStatus(1);
    expect(status.hours).toEqual([{ days: [1, 2, 3, 4, 5], start: "08:00", end: "18:00" }]);
    expect(status).toMatchObject({
      required: true,
      published: false,
      hoursReviewed: false,
      serviceComplete: true,
    });
  });
  it("does not require existing accounts to repeat setup", async () => {
    delete metadata.studioSetup;
    expect((await studioSetupStatus(1)).required).toBe(false);
  });
  it("rejects locked accounts", async () => {
    db.user.findUnique.mockResolvedValue({ locked: true });
    await expect(studioSetupStatus(1)).rejects.toThrow("signin_required");
  });
  it("confirms only the reviewed revision and preserves other metadata", async () => {
    const status = await studioSetupStatus(1);
    await saveStudioSetup(1, { action: "confirm-hours", revision: status.revision });
    expect(metadata.custom).toEqual({ preserve: true });
    expect((await studioSetupStatus(1)).hoursReviewed).toBe(true);
    expect(db.eventType.updateMany).not.toHaveBeenCalled();
  });
  it("rejects stale confirmation and clears hours approval after changes", async () => {
    const before = await studioSetupStatus(1);
    await saveStudioSetup(1, { action: "confirm-hours", revision: before.revision });
    db.schedule.findFirst.mockResolvedValue({
      id: 10,
      timeZone: "Europe/Vienna",
      availability: [{ ...hours[0], endTime: new Date("1970-01-01T17:00:00Z") }],
    });
    expect((await studioSetupStatus(1)).hoursReviewed).toBe(false);
    await expect(saveStudioSetup(1, { action: "confirm-hours", revision: before.revision })).rejects.toThrow(
      "setup_changed"
    );
  });
  it("refuses to publish unreviewed hours or another account’s service", async () => {
    let status = await studioSetupStatus(1);
    await expect(
      saveStudioSetup(1, { action: "publish", revision: status.revision, serviceIds: [20] })
    ).rejects.toThrow();
    await saveStudioSetup(1, { action: "confirm-hours", revision: status.revision });
    status = await studioSetupStatus(1);
    await expect(
      saveStudioSetup(1, { action: "publish", revision: status.revision, serviceIds: [99] })
    ).rejects.toThrow();
    expect(db.eventType.updateMany).not.toHaveBeenCalled();
  });
  it("publishes only selected owned services after review", async () => {
    let status = await studioSetupStatus(1);
    await saveStudioSetup(1, { action: "confirm-hours", revision: status.revision });
    status = await studioSetupStatus(1);
    await saveStudioSetup(1, { action: "publish", revision: status.revision, serviceIds: [20] });
    expect(db.eventType.updateMany).toHaveBeenCalledWith({
      where: { id: 20, userId: 1, teamId: null },
      data: { hidden: false, metadata: { studioDraft: false } },
    });
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });
  it("does not fall back to studio hours for an explicitly closed service schedule", async () => {
    db.eventType.findMany.mockResolvedValue([
      { id: 20, title: "Closed", slug: "closed", length: 60, hidden: true, schedule: { availability: [] } },
    ]);
    expect((await studioSetupStatus(1)).serviceComplete).toBe(false);
  });
  it("rejects empty, invalid and extra action fields", () => {
    for (const input of [
      { action: "publish", revision: "a".repeat(64), serviceIds: [] },
      { action: "confirm-hours", revision: "x" },
      { action: "confirm-hours", revision: "a".repeat(64), userId: 2 },
    ])
      expect(setupActionSchema.safeParse(input).success).toBe(false);
  });
});

it("invalidates publication review after a price change", async () => {
  const status = await studioSetupStatus(1);
  db.eventType.findMany.mockResolvedValue([
    {
      id: 20,
      title: "Facial",
      slug: "facial",
      length: 60,
      hidden: true,
      metadata: { serviceDisplayPrice: { enabled: true, amountMinor: 14900, currency: "EUR" } },
      schedule: { availability: hours },
    },
  ]);
  await expect(
    saveStudioSetup(1, { action: "publish", revision: status.revision, serviceIds: [20] })
  ).rejects.toThrow("setup_changed");
  expect(db.eventType.updateMany).not.toHaveBeenCalled();
});
it("preserves configured date-only opening hours", async () => {
  const availability = [{ ...hours[0], days: [], date: new Date("2030-12-01T00:00:00Z") }];
  db.schedule.findFirst.mockResolvedValue({ id: 10, timeZone: "Europe/Vienna", availability });
  db.eventType.findMany.mockResolvedValue([
    { id: 20, title: "Special day", slug: "special", length: 60, hidden: true, schedule: { availability } },
  ]);
  expect(await studioSetupStatus(1)).toMatchObject({ hoursComplete: true, serviceComplete: true });
});

it("invalidates reviewed hours when a holiday exception changes", async () => {
  const before = await studioSetupStatus(1);
  await saveStudioSetup(1, { action: "confirm-hours", revision: before.revision });
  db.schedule.findFirst.mockResolvedValue({
    id: 10,
    timeZone: "Europe/Vienna",
    availability: [
      ...hours,
      {
        days: [],
        date: new Date("2030-12-25T00:00:00Z"),
        startTime: new Date("1970-01-01T00:00:00Z"),
        endTime: new Date("1970-01-01T00:00:00Z"),
      },
    ],
  });
  expect((await studioSetupStatus(1)).hoursReviewed).toBe(false);
});
