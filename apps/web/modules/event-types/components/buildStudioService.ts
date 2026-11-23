import { createEventTypeInput } from "@calcom/features/eventtypes/lib/schemas";
export type StudioServiceDraft = {
  title: string;
  duration: string;
  price: string;
  showPrice: boolean;
  currency: string;
  description: string;
  slug: string;
  address: string;
  locationMode: "studio" | "link";
  meetingLink: string;
  visible: boolean;
  timeZone: string;
};
export type ServiceField = "title" | "duration" | "price" | "slug" | "address" | "meetingLink";
export function buildStudioService(draft: StudioServiceDraft) {
  const fail = (field: ServiceField, key: string) => ({ success: false as const, field, key });
  const title = draft.title.trim(),
    slug = draft.slug.trim(),
    duration = Number(draft.duration),
    price = Number(draft.price.trim().replace(",", "."));
  if (!title) return fail("title", "ux_title_required");
  if (!Number.isInteger(duration) || duration < 1 || duration > 1440)
    return fail("duration", "ux_duration_invalid");
  if (
    draft.showPrice &&
    (!/^(?:\d+|\d*[.,]\d{1,2})$/.test(draft.price.trim()) ||
      !Number.isFinite(price) ||
      price < 0 ||
      price > 999999.99)
  )
    return fail("price", "ux_price_invalid");
  if (!/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(slug)) return fail("slug", "ux_slug_invalid");
  if (draft.locationMode === "studio" && !draft.address.trim()) return fail("address", "ux_address_required");
  if (draft.locationMode === "link") {
    try {
      const url = new URL(draft.meetingLink.trim());
      if (
        url.protocol !== "https:" ||
        !url.hostname ||
        url.username ||
        url.password ||
        draft.meetingLink.length > 2000
      )
        return fail("meetingLink", "ux_invalid_meeting_link");
    } catch {
      return fail("meetingLink", "ux_invalid_meeting_link");
    }
  }
  const result = createEventTypeInput.safeParse({
    title,
    slug,
    length: duration,
    description: draft.description,
    hidden: !draft.visible,
    disableGuests: true,
    locations:
      draft.locationMode === "link"
        ? [{ type: "link", link: draft.meetingLink.trim(), displayLocationPublicly: false }]
        : [{ type: "inPerson", address: draft.address.trim() }],
    lockTimeZoneToggleOnBookingPage: true,
    lockedTimeZone: draft.timeZone,
    metadata: {
      studioDraft: !draft.visible,
      serviceDisplayPrice: {
        enabled: draft.showPrice,
        amountMinor: draft.showPrice ? Math.round(price * 100) : 0,
        currency: draft.currency,
      },
    },
  });
  return result.success ? { success: true as const, input: result.data } : fail("price", "ux_price_invalid");
}
