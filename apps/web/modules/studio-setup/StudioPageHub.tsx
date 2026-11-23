"use client";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import { trpc } from "@calcom/trpc/react";
import { Button } from "@calcom/ui/components/button";
import { showToast } from "@calcom/ui/components/toast";
export function StudioPageHub() {
  const { t } = useLocale();
  const { data: user } = trpc.viewer.me.get.useQuery();
  const url = user?.username ? `${WEBAPP_URL}/${encodeURIComponent(user.username)}` : null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-emphasis text-2xl font-semibold">{t("ux_my_page")}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          ["ux_setup_profile", "ux_setup_profile_help", "/studio/profile"],
          ["event_types_page_title", "ux_setup_services_help", "/event-types"],
          ["ux_page_design", "ux_page_design_help", "/settings/my-account/appearance"],
          ["ux_setup_hours", "ux_setup_hours_help", "/availability"],
        ].map(([title, help, href]) => (
          <section key={href} className="border-subtle space-y-3 rounded-xl border p-5">
            <h2 className="font-semibold">{t(title)}</h2>
            <p className="text-subtle text-sm">{t(help)}</p>
            <Button color="secondary" href={href}>
              {t("ux_setup_edit")}
            </Button>
          </section>
        ))}
      </div>
      {url && (
        <section className="border-subtle space-y-4 rounded-xl border p-5">
          <h2 className="font-semibold">{t("ux_preview_share")}</h2>
          <p className="break-all text-sm">{url}</p>
          <div className="flex flex-wrap gap-3">
            <Button href={url} target="_blank" rel="noreferrer">
              {t("ux_setup_open")}
            </Button>
            <Button
              color="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  showToast(t("copied"), "success");
                } catch {
                  showToast(t("ux_setup_error"), "error");
                }
              }}>
              {t("copy_link")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
