import { describe, expect, it } from "vitest";
import { parseStudioBookingPrefill } from "./studioBookingPrefill";

const now = 1000000;
const data = {
  owner: "demo",
  path: "/demo/facial",
  expires: now + 600000,
  name: "Demo Customer",
  email: "customer@example.invalid",
  attendeePhoneNumber: "",
};
describe("private studio booking prefill", () => {
  it("returns only customer fields for the same owner and service", () =>
    expect(parseStudioBookingPrefill(JSON.stringify(data), data.path, data.owner, now)).toEqual({
      name: data.name,
      email: data.email,
      attendeePhoneNumber: "",
    }));
  it.each([
    [data.path, "other", now],
    ["/demo/other", data.owner, now],
    [data.path, data.owner, data.expires],
  ])("rejects wrong account, service and expired data", (path, owner, time) =>
    expect(
      parseStudioBookingPrefill(JSON.stringify(data), String(path), String(owner), Number(time))
    ).toBeNull());
  it("rejects malformed and excessive lifetime payloads", () => {
    expect(parseStudioBookingPrefill("bad", data.path, data.owner, now)).toBeNull();
    expect(
      parseStudioBookingPrefill(
        JSON.stringify({ ...data, expires: now + 600001 }),
        data.path,
        data.owner,
        now
      )
    ).toBeNull();
  });
});
