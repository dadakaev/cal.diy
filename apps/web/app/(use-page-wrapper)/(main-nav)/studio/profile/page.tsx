import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { ShellMainAppDir } from "app/(use-page-wrapper)/(main-nav)/ShellMainAppDir";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { StudioProfileView } from "~/studio-setup/StudioProfileView";
export const metadata = { title: "Studio | Fixmit", robots: { index: false, follow: false } };
export default async function Page() {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  if (!session?.user?.id) redirect("/auth/login?callbackUrl=%2Fstudio");
  return (
    <ShellMainAppDir heading="Fixmit Studio">
      <StudioProfileView />
    </ShellMainAppDir>
  );
}
