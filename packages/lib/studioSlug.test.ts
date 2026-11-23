import { describe, expect, it } from "vitest";
import { studioSlug } from "./studioSlug";

describe("studio booking addresses", () => {
  it.each([
    ["Gesichtsbehandlung", "gesichtsbehandlung"],
    ["Épilation à la cire", "epilation-a-la-cire"],
    ["Лифтинг лица", "lifting-litsa"],
    ["Щёки и шея", "shcheki-i-sheya"],
    ["Straße & Schönheit", "strasse-schonheit"],
    ["Pequeña sesión", "pequena-sesion"],
  ])("creates usable addresses from %s", (title, slug) => expect(studioSlug(title)).toBe(slug));
  it("keeps editing separators but strips them from generated addresses", () => {
    expect(studioSlug("My-", true)).toBe("my-");
    expect(studioSlug("My-")).toBe("my");
    expect(studioSlug("A ".repeat(60)).length).toBeLessThanOrEqual(50);
  });
});
