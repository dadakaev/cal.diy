import { z } from "zod";
export const STUDIO_PREFILL_KEY = "fixmit.studio.booking-prefill.v1";
const schema = z
  .object({
    owner: z.string().min(1),
    path: z.string().startsWith("/"),
    expires: z.number(),
    name: z.string().max(200),
    email: z.string().email(),
    attendeePhoneNumber: z.string().max(50),
  })
  .strict();
export function parseStudioBookingPrefill(
  raw: string | null,
  path: string,
  owner: string | null | undefined,
  now = Date.now()
) {
  try {
    const data = schema.parse(JSON.parse(raw ?? "null"));
    if (data.path !== path || data.owner !== owner || data.expires <= now || data.expires > now + 600_000)
      return null;
    return { name: data.name, email: data.email, attendeePhoneNumber: data.attendeePhoneNumber };
  } catch {
    return null;
  }
}
