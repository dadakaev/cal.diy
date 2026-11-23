"use client";
import { FULL_NAME_LENGTH_MAX_LIMIT } from "@calcom/lib/constants";
import { getUserAvatarUrl } from "@calcom/lib/getAvatarUrl";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import {
  publicBookingLanguageNames,
  publicBookingLanguageSchema,
  publicBookingLanguages,
  readPublicBookingLanguage,
} from "@calcom/lib/publicBookingLanguage";
import { readStudioAddress } from "@calcom/prisma/zod-utils";
import { type RouterInputs, type RouterOutputs, trpc } from "@calcom/trpc/react";
import { UserAvatar } from "@calcom/ui/components/avatar";
import { Button } from "@calcom/ui/components/button";
import { TextField } from "@calcom/ui/components/form";
import { ImageUploader } from "@calcom/ui/components/image-uploader";
import { showToast } from "@calcom/ui/components/toast";
import { revalidateSettingsProfile } from "app/cache/path/settings/my-account";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

type Source = {
  name: string | null;
  bio: string | null;
  metadata: unknown;
  avatarUrl: string | null;
  locale: string | null;
};
function valuesOf(user: Source) {
  const locale = publicBookingLanguageSchema.safeParse(user.locale);
  return {
    name: user.name ?? "",
    bio: user.bio ?? "",
    address: readStudioAddress(user.metadata),
    language: readPublicBookingLanguage(user.metadata) ?? (locale.success ? locale.data : "en"),
    avatarUrl: user.avatarUrl,
  };
}
export function StudioProfileView() {
  const query = trpc.viewer.me.get.useQuery();
  const { t } = useLocale();
  if (!query.data)
    return (
      <div role="status" className="p-6">
        {t(query.isError ? "ux_setup_error" : "loading")}
        {query.isError && <Button onClick={() => void query.refetch()}>{t("retry")}</Button>}
      </div>
    );
  return <ProfileForm key={query.data.id} user={query.data} />;
}
function ProfileForm({ user }: { user: RouterOutputs["viewer"]["me"]["get"] }) {
  const { t } = useLocale();
  const utils = trpc.useUtils();
  const router = useRouter();
  const fromSetup = useSearchParams()?.get("fromSetup") === "1";
  const [values, setValues] = useState(() => valuesOf(user));
  const [saved, setSaved] = useState(() => valuesOf(user));
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  const mutation = trpc.viewer.me.updateProfile.useMutation({
    onSuccess: async () => {
      await utils.viewer.me.invalidate();
      const next = valuesOf(await utils.viewer.me.get.fetch());
      setValues(next);
      setSaved(next);
      revalidateSettingsProfile();
      showToast(t("settings_updated_successfully"), "success");
      if (fromSetup) router.push("/studio");
    },
    onError: () => setError(t("error_updating_settings")),
  });
  const busy = checking || mutation.isPending;
  async function save() {
    if (busy || !dirty) return;
    setChecking(true);
    setError("");
    try {
      const latest = valuesOf(await utils.viewer.me.get.fetch());
      for (const key of Object.keys(values) as (keyof typeof values)[]) {
        if (values[key] !== saved[key] && latest[key] !== saved[key]) {
          setError(t("ux_profile_changed"));
          return;
        }
      }
      const input: RouterInputs["viewer"]["me"]["updateProfile"] = {};
      if (values.name !== saved.name) input.name = values.name.trim();
      if (values.bio !== saved.bio) input.bio = values.bio;
      if (values.avatarUrl !== saved.avatarUrl) input.avatarUrl = values.avatarUrl;
      if (values.address !== saved.address || values.language !== saved.language)
        input.metadata = {
          ...(values.address !== saved.address ? { defaultInPersonAddress: values.address.trim() } : {}),
          ...(values.language !== saved.language ? { bookingPageLanguage: values.language } : {}),
        };
      mutation.mutate(input);
    } catch {
      setError(t("error_updating_settings"));
    } finally {
      setChecking(false);
    }
  }
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-emphasis text-2xl font-semibold">{t("ux_setup_profile")}</h1>
      <p className="text-subtle">{t("ux_setup_profile_help")}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}>
        <fieldset disabled={busy} className="space-y-6">
          <div className="border-subtle flex flex-wrap items-center gap-5 rounded-xl border p-5">
            <UserAvatar
              size="lg"
              user={{ ...user, avatarUrl: values.avatarUrl }}
              previewSrc={values.avatarUrl}
            />
            <ImageUploader
              target="avatar"
              id="studio-logo-upload"
              buttonMsg={t("ux_choose_logo")}
              imageSrc={getUserAvatarUrl({ avatarUrl: values.avatarUrl })}
              triggerButtonColor="secondary"
              handleAvatarChange={(avatar) =>
                setValues((current) => ({ ...current, avatarUrl: avatar ?? null }))
              }
            />
            {values.avatarUrl && (
              <Button
                color="minimal"
                type="button"
                onClick={() => setValues((current) => ({ ...current, avatarUrl: null }))}>
                {t("remove")}
              </Button>
            )}
          </div>
          <TextField
            label={t("studio_name")}
            name="studioName"
            value={values.name}
            required
            maxLength={FULL_NAME_LENGTH_MAX_LIMIT}
            onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))}
          />
          <TextField
            label={t("studio_address")}
            name="studioAddress"
            value={values.address}
            maxLength={500}
            autoComplete="street-address"
            onChange={(event) => setValues((current) => ({ ...current, address: event.target.value }))}
          />
          <p className="text-subtle text-sm">{t("ux_address_help")}</p>
          <label className="block space-y-2 text-sm font-medium">
            {t("landing_description")}
            <textarea
              name="studioDescription"
              className="border-default bg-default block min-h-32 w-full rounded-md border p-3 font-normal"
              maxLength={10000}
              value={values.bio}
              onChange={(event) => setValues((current) => ({ ...current, bio: event.target.value }))}
            />
          </label>
          <label className="block space-y-2 text-sm font-medium">
            {t("ux_booking_language")}
            <select
              name="bookingLanguage"
              className="border-default bg-default block w-full rounded-md border p-3"
              value={values.language}
              onChange={(event) => {
                const value = publicBookingLanguageSchema.parse(event.target.value);
                setValues((current) => ({ ...current, language: value }));
              }}>
              {publicBookingLanguages.map((language) => (
                <option key={language} value={language}>
                  {publicBookingLanguageNames[language]}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p role="alert" className="text-error">
              {error}
            </p>
          )}
          <div className="bg-default border-subtle sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t py-4">
            <p role="status" className="text-subtle text-sm">
              {t(dirty ? "ux_unsaved" : "ux_saved")}
            </p>
            <Button type="submit" loading={busy} disabled={!dirty}>
              {t("ux_publish_changes")}
            </Button>
          </div>
        </fieldset>
      </form>
      <Button color="secondary" href={fromSetup ? "/studio" : "/studio/page"}>
        {t("back")}
      </Button>
    </div>
  );
}
