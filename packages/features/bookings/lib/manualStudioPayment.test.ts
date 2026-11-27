import { beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.hoisted(() => vi.fn());
vi.mock("@calcom/prisma", () => ({ default: { user: { findUnique: user } } }));

import { authorizeManualStudioPayment } from "./manualStudioPayment";

beforeEach(() => {
  vi.resetAllMocks();
  user.mockResolvedValue({ locked: false });
});
describe("manual studio payment authorization", () => {
  it("leaves public online payments unchanged", async () => {
    expect(await authorizeManualStudioPayment(undefined, undefined, 7)).toBe(false);
    expect(user).not.toHaveBeenCalled();
  });
  it.each([undefined, -1, 8])("rejects non-owner identity %s", async (id) => {
    await expect(authorizeManualStudioPayment("studio", id, 7)).rejects.toThrow("manual_payment_forbidden");
  });
  it("permits the signed in provider", async () => {
    expect(await authorizeManualStudioPayment("studio", 7, 7)).toBe(true);
  });
  it("rejects locked accounts", async () => {
    user.mockResolvedValue({ locked: true });
    await expect(authorizeManualStudioPayment("studio", 7, 7)).rejects.toThrow();
  });
  it("does not change existing payments on reschedule", async () => {
    await expect(authorizeManualStudioPayment("studio", 7, 7, "existing")).rejects.toThrow();
  });
});
