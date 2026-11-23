"use client";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import { STUDIO_PREFILL_KEY } from "@calcom/lib/studioBookingPrefill";
import { Button } from "@calcom/ui/components/button";
import { useEffect, useState } from "react";
import type { Customer } from "./customer-directory";

type Choice = { id: number; title: string; slug: string; ready: boolean; hidden: boolean };
export function CustomerAppointment({ customer }: { customer: Customer }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ username: string | null; services: Choice[] } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setError(false);
    fetch("/api/studio/setup", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setData(await response.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [open]);
  function choose(service: Choice) {
    if (!data?.username) return;
    const path = `/${encodeURIComponent(data.username)}/${encodeURIComponent(service.slug)}`;
    try {
      sessionStorage.setItem(
        STUDIO_PREFILL_KEY,
        JSON.stringify({
          owner: data.username,
          path,
          expires: Date.now() + 600_000,
          name: customer.name || "",
          email: customer.email,
          attendeePhoneNumber: customer.phoneNumber || "",
        })
      );
      window.location.assign(path);
    } catch {
      setError(true);
    }
  }
  return (
    <div className="mt-5 space-y-3">
      <Button onClick={() => setOpen(!open)} aria-expanded={open}>
        {t("ux_new_appointment")}
      </Button>
      {open && (
        <section className="border-subtle space-y-3 rounded-xl border p-4">
          <p className="text-sm">{t("ux_customer_booking_help")}</p>
          {error ? (
            <p role="alert">{t("ux_setup_error")}</p>
          ) : !data ? (
            <p role="status">{t("loading")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.services
                .filter((service) => service.ready && !service.hidden)
                .map((service) => (
                  <Button key={service.id} color="secondary" onClick={() => choose(service)}>
                    {service.title}
                  </Button>
                ))}
              {!data.services.some((service) => service.ready && !service.hidden) && (
                <Button href="/event-types?dialog=new">{t("ux_setup_new_service")}</Button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
