import { describe, expect, it } from "vitest";
import { isStudioServiceDraft } from "./studioServiceDraft";

describe("studio service draft compatibility", () => {
  it("blocks only explicitly marked drafts", () => {
    expect(isStudioServiceDraft({ studioDraft: true })).toBe(true);
  });
  it.each([
    null,
    {},
    { studioDraft: false },
    { studioDraft: "true" },
    { hidden: true },
    [],
  ])("preserves legacy private services", (metadata) => {
    expect(isStudioServiceDraft(metadata)).toBe(false);
  });
});
