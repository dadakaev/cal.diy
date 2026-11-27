import { ErrorWithCode } from "@calcom/lib/errors";
import prisma from "@calcom/prisma";
export async function authorizeManualStudioPayment(
  request: unknown,
  userId: number | undefined,
  ownerId: number | null,
  rescheduleUid?: string | null
) {
  if (request !== "studio") return false;
  if (!userId || userId !== ownerId || rescheduleUid)
    throw ErrorWithCode.Factory.Forbidden("manual_payment_forbidden");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { locked: true } });
  if (!user || user.locked) throw ErrorWithCode.Factory.Forbidden("manual_payment_forbidden");
  return true;
}
