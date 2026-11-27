import { createHash } from "node:crypto";
import process from "node:process";
import { studioAccountRateLimit } from "@calcom/features/auth/lib/studioAccountSecurity";
import prisma from "@calcom/prisma";
import { billingEnabled, entitled } from "./fixmitBilling";
export class AminaError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
export async function aminaAuth(request: Request, write = false) {
  if (
    process.env.FIXMIT_AMINA_READ_ENABLED !== "true" ||
    (write && process.env.FIXMIT_AMINA_WRITE_ENABLED !== "true")
  )
    throw new AminaError(404, "not_available");
  const header = request.headers.get("authorization") || "",
    prefix = process.env.API_KEY_PREFIX || "cal_";
  const key = header.startsWith(`Bearer ${prefix}`) ? header.slice(7 + prefix.length) : "";
  if (!/^[a-f0-9]{32}$/.test(key)) throw new AminaError(401, "unauthorized");
  if (
    !(await studioAccountRateLimit(
      "amina-manual",
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown",
      write ? 30 : 180
    ))
  )
    throw new AminaError(429, "rate_limited");
  const owner = await prisma.user.findFirst({
    where: { username: "azbeauty", locked: false },
    select: { id: true, username: true, name: true, email: true, timeZone: true, locale: true },
  });
  const access = await prisma.apiKey.findUnique({
    where: { hashedKey: createHash("sha256").update(key).digest("hex") },
    select: { userId: true, teamId: true, expiresAt: true },
  });
  if (
    !owner ||
    !access ||
    access.userId !== owner.id ||
    access.teamId !== null ||
    (access.expiresAt && access.expiresAt <= new Date())
  )
    throw new AminaError(401, "unauthorized");
  if (billingEnabled() && !(await entitled(owner.id))) throw new AminaError(404, "not_available");
  return owner;
}
export type AminaOwner = Awaited<ReturnType<typeof aminaAuth>>;
