"use client";
import type { TCreateEventTypeInput } from "@calcom/features/eventtypes/lib/schemas";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import { studioSlug } from "@calcom/lib/studioSlug";
import { serviceDisplayPriceCurrencies } from "@calcom/prisma/serviceDisplayPrice";
import { readStudioAddress, userMetadata } from "@calcom/prisma/zod-utils";
import { trpc } from "@calcom/trpc/react";
import { Button } from "@calcom/ui/components/button";
import { TextField } from "@calcom/ui/components/form";
import { type FormEvent, useEffect, useState } from "react";
import { buildStudioService, type ServiceField } from "./buildStudioService";

type Setup = {
  required: boolean;
  hoursComplete: boolean;
  timeZone: string;
  hours: { days: number[]; start: string; end: string }[];
};
export function StudioServiceCreateForm({
  pending,
  serverError,
  onCreate,
}: {
  pending: boolean;
  serverError?: string;
  onCreate: (values: TCreateEventTypeInput) => void;
}) {
  const { t, i18n } = useLocale();
  const { data: profile } = trpc.viewer.me.get.useQuery();
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("30");
  const [price, setPrice] = useState("");
  const [showPrice, setShowPrice] = useState(true);
  const [currency, setCurrency] = useState("EUR");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [address, setAddress] = useState("");
  const [addressEdited, setAddressEdited] = useState(false);
  const [locationMode, setLocationMode] = useState<"studio" | "link">("studio");
  const [meetingLink, setMeetingLink] = useState("");
  const [visible, setVisible] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<{ field: ServiceField; key: string } | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [setupLoaded, setSetupLoaded] = useState(false);
  useEffect(() => {
    if (profile && !addressEdited) setAddress(readStudioAddress(profile.metadata));
  }, [profile, addressEdited]);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch("/api/studio/setup", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const value: Setup = await response.json();
        if (!controller.signal.aborted) setSetup(value);
      } catch {
      } finally {
        if (!controller.signal.aborted) setSetupLoaded(true);
      }
    };
    void load();
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
    };
  }, []);
  const metadata = userMetadata.safeParse(profile?.metadata);
  const preparing =
    setup?.required ??
    (metadata.success && metadata.data?.studioSetup?.required && !metadata.data.studioSetup.published);
  const publish = visible ?? !preparing;
  const hours = setup?.hours
    .map(
      (row) =>
        `${row.days.map((day) => new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day)))).join(", ")}: ${row.start}–${row.end}`
    )
    .join(" · ");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !profile || !setupLoaded) return;
    setProblem(null);
    const result = buildStudioService({
      title,
      duration,
      price,
      showPrice,
      currency,
      description,
      slug,
      address,
      locationMode,
      meetingLink,
      visible: publish,
      timeZone: profile.timeZone,
    });
    if (!result.success) {
      setProblem(result);
      requestAnimationFrame(() => document.getElementById(`studio-service-${result.field}`)?.focus());
      return;
    }
    onCreate(result.input);
  }
  const invalid = (field: ServiceField) => problem?.field === field;
  return (
    <form noValidate onSubmit={submit} className="space-y-4" aria-busy={pending || !profile || !setupLoaded}>
      <TextField
        id="studio-service-title"
        labelProps={{ htmlFor: "studio-service-title" }}
        name="title"
        label={t("ux_service_name")}
        value={title}
        required
        maxLength={100}
        aria-invalid={invalid("title")}
        onChange={(event) => {
          setTitle(event.target.value);
          if (!slugEdited) setSlug(studioSlug(event.target.value));
        }}
      />
      <TextField
        id="studio-service-duration"
        labelProps={{ htmlFor: "studio-service-duration" }}
        name="duration"
        label={t("duration")}
        type="number"
        min={1}
        max={1440}
        value={duration}
        required
        aria-invalid={invalid("duration")}
        onChange={(event) => setDuration(event.target.value)}
        addOnSuffix={t("minutes")}
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showPrice} onChange={(event) => setShowPrice(event.target.checked)} />
        {t("service_display_price_title")}
      </label>
      {showPrice && (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            id="studio-service-price"
            labelProps={{ htmlFor: "studio-service-price" }}
            name="price"
            label={t("price")}
            inputMode="decimal"
            value={price}
            required
            aria-invalid={invalid("price")}
            onChange={(event) => setPrice(event.target.value)}
          />
          <label className="text-sm">
            {t("currency")}
            <select
              aria-label={t("currency")}
              className="border-default bg-default mt-1 block w-full rounded border p-2"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}>
              {serviceDisplayPriceCurrencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {locationMode === "studio" && (
        <TextField
          id="studio-service-address"
          labelProps={{ htmlFor: "studio-service-address" }}
          name="address"
          label={t("studio_address")}
          value={address}
          maxLength={500}
          aria-invalid={invalid("address")}
          onChange={(event) => {
            setAddress(event.target.value);
            setAddressEdited(true);
          }}
        />
      )}
      <p className="text-subtle text-sm">
        {hours
          ? `${t("availability")}: ${hours} (${setup?.timeZone})`
          : t(setup?.hoursComplete ? "ux_custom_hours" : "ux_service_hours_help")}
      </p>
      <details open={!!problem || !!serverError}>
        <summary className="cursor-pointer font-medium">{t("ux_more_settings")}</summary>
        <div className="mt-4 space-y-4">
          <TextField
            name="description"
            label={t("description")}
            value={description}
            maxLength={10000}
            onChange={(event) => setDescription(event.target.value)}
          />
          <TextField
            id="studio-service-slug"
            labelProps={{ htmlFor: "studio-service-slug" }}
            name="slug"
            label={t("studio_booking_address")}
            value={slug}
            maxLength={50}
            aria-invalid={invalid("slug")}
            onChange={(event) => {
              setSlug(studioSlug(event.target.value, true));
              setSlugEdited(true);
            }}
          />
          <label className="block text-sm">
            {t("ux_service_location")}
            <select
              aria-label={t("ux_service_location")}
              className="border-default bg-default mt-1 block w-full rounded border p-2"
              value={locationMode}
              onChange={(event) => setLocationMode(event.target.value === "link" ? "link" : "studio")}>
              <option value="studio">{t("ux_at_studio")}</option>
              <option value="link">{t("ux_online_link")}</option>
            </select>
          </label>
          {locationMode === "link" && (
            <TextField
              id="studio-service-meetingLink"
              labelProps={{ htmlFor: "studio-service-meetingLink" }}
              name="meetingLink"
              label={t("ux_meeting_link")}
              type="url"
              value={meetingLink}
              maxLength={2000}
              placeholder="https://"
              aria-invalid={invalid("meetingLink")}
              onChange={(event) => setMeetingLink(event.target.value)}
            />
          )}
        </div>
      </details>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={publish} onChange={(event) => setVisible(event.target.checked)} />
        {t("ux_service_visible")}
      </label>
      {(problem || serverError) && (
        <p id="studio-service-error" role="alert" className="text-error text-sm">
          {problem ? t(problem.key) : serverError}
        </p>
      )}
      <div className="bg-default border-subtle sticky bottom-0 flex justify-end border-t py-3">
        <Button
          type="submit"
          loading={pending || !profile || !setupLoaded}
          disabled={pending || !profile || !setupLoaded}>
          {t(publish ? "ux_save_online" : "ux_save_draft")}
        </Button>
      </div>
    </form>
  );
}
