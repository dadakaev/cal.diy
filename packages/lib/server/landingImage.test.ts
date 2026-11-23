import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { upsert, createAsset } = vi.hoisted(() => ({
  upsert: vi.fn().mockResolvedValue({}),
  createAsset: vi.fn(),
}));
vi.mock("@calcom/prisma", () => ({
  prisma: { avatar: { upsert }, studioPageAsset: { create: createAsset } },
}));

import { uploadLandingImage, uploadLandingSectionImage } from "./landingImage";

describe("landing image storage", () => {
  beforeEach(() => upsert.mockClear());
  it("normalizes uploaded bytes and scopes the banner to its owner", async () => {
    const input = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "#fff" } })
      .jpeg()
      .toBuffer();
    const url = await uploadLandingImage(123, `data:image/jpeg;base64,${input.toString("base64")}`);
    expect(url).toMatch(/^\/api\/avatar\/[a-f0-9-]+\.png$/);
    const args = upsert.mock.calls[0][0];
    expect(args.where.teamId_userId_isBanner).toEqual({ teamId: 0, userId: 123, isBanner: true });
    const result = await sharp(Buffer.from(args.create.data.split(",")[1], "base64")).metadata();
    expect(result.width).toBe(1400);
    expect(result.height).toBe(700);
    expect(result.format).toBe("png");
  });
  it("rejects malformed bytes before writing storage", async () => {
    await expect(uploadLandingImage(123, "data:image/png;base64,bm90YW5pbWFnZQ==")).rejects.toThrow();
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe("section image storage", () => {
  beforeEach(() => {
    upsert.mockClear();
    createAsset.mockReset();
  });
  it("stores distinct section images without overwriting the profile banner", async () => {
    createAsset.mockResolvedValueOnce({ id: "first" }).mockResolvedValueOnce({ id: "second" });
    const bytes = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "#fff" } })
      .jpeg()
      .toBuffer();
    const input = `data:image/jpeg;base64,${bytes.toString("base64")}`;
    expect(await uploadLandingSectionImage(123, input)).toBe("/api/studio-page-images/first.png");
    expect(await uploadLandingSectionImage(123, input)).toBe("/api/studio-page-images/second.png");
    expect(upsert).not.toHaveBeenCalled();
    expect(createAsset.mock.calls[0][0].data.userId).toBe(123);
    const image = await sharp(Buffer.from(createAsset.mock.calls[0][0].data.data, "base64")).metadata();
    expect(image).toMatchObject({ width: 1024, height: 512, format: "png" });
  });
  it("rejects malformed and oversized section images before writing", async () => {
    await expect(uploadLandingSectionImage(123, "data:image/png;base64,bm90YW5pbWFnZQ==")).rejects.toThrow();
    await expect(
      uploadLandingSectionImage(123, `data:image/png;base64,${Buffer.alloc(2_000_001).toString("base64")}`)
    ).rejects.toThrow();
    expect(createAsset).not.toHaveBeenCalled();
  });
});
