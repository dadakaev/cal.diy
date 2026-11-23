import { describe, expect, it } from "vitest";
import { buildStudioService, type StudioServiceDraft } from "./buildStudioService";

const draft: StudioServiceDraft = {
  title: "Facial",
  duration: "60",
  price: "89,50",
  showPrice: true,
  currency: "EUR",
  description: "",
  slug: "facial",
  address: "Demo street 1",
  locationMode: "studio",
  meetingLink: "",
  visible: false,
  timeZone: "Europe/Vienna",
};
describe("simple studio service form", () => {
  it("creates a protected draft with display price, venue and inherited studio timezone", () => {
    const result = buildStudioService(draft);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.input).toMatchObject({
        hidden: true,
        disableGuests: true,
        lockedTimeZone: "Europe/Vienna",
        metadata: {
          studioDraft: true,
          serviceDisplayPrice: { enabled: true, amountMinor: 8950, currency: "EUR" },
        },
      });
      expect(result.input.scheduleId).toBeUndefined();
      expect(result.input.metadata?.apps).toBeUndefined();
    }
  });
  it("can hide the price without requesting an online payment", () => {
    const result = buildStudioService({ ...draft, price: "", showPrice: false, visible: true });
    expect(result.success).toBe(true);
    if (result.success)
      expect(result.input).toMatchObject({
        hidden: false,
        metadata: { studioDraft: false, serviceDisplayPrice: { enabled: false, amountMinor: 0 } },
      });
  });
  it("supports online services without a physical address and keeps the invitation private", () => {
    const result = buildStudioService({
      ...draft,
      address: "",
      locationMode: "link",
      meetingLink: "https://example.invalid/meeting",
    });
    expect(result.success).toBe(true);
    if (result.success)
      expect(result.input.locations).toEqual([
        { type: "link", link: "https://example.invalid/meeting", displayLocationPublicly: false },
      ]);
  });
  it.each([
    { title: "  " },
    { duration: "0" },
    { duration: "30.5" },
    { duration: "1441" },
    { price: "1.005" },
    { price: "-1" },
    { price: "1e2" },
    { price: "1000000" },
    { slug: "bad/slug" },
    { address: " " },
    { locationMode: "link" as const, meetingLink: "javascript:alert(1)" },
    { locationMode: "link" as const, meetingLink: "https://user:password@example.invalid" },
  ])("rejects incomplete or unsafe input %j", (patch) =>
    expect(buildStudioService({ ...draft, ...patch }).success).toBe(false));
});
