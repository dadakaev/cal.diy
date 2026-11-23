import { Dialog } from "@calcom/features/components/controlled-dialog";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import { useTypedQuery } from "@calcom/lib/hooks/useTypedQuery";
import type { EventType } from "@calcom/prisma/client";
import type { MembershipRole } from "@calcom/prisma/enums";
import { SchedulingType } from "@calcom/prisma/enums";
import { DialogContent } from "@calcom/ui/components/dialog";
import { showToast } from "@calcom/ui/components/toast";
import { isValidPhoneNumber } from "libphonenumber-js/max";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { useCreateEventType } from "~/event-types/hooks/useCreateEventType";
import { StudioServiceCreateForm } from "./StudioServiceCreateForm";

// this describes the uniform data needed to create a new event type on Profile or Team
export interface EventTypeParent {
  teamId: number | null | undefined; // if undefined, then it's a profile
  membershipRole?: MembershipRole | null;
  name?: string | null;
  slug?: string | null;
  image?: string | null;
}

export interface ProfileOption {
  teamId: number | null | undefined;
  label: string | null;
  image: string;
  membershipRole: MembershipRole | null | undefined;
  slug: string | null;
  permissions: {
    canCreateEventType: boolean;
  };
}

const locationFormSchema = z.array(
  z.object({
    locationType: z.string(),
    locationAddress: z.string().optional(),
    displayLocationPublicly: z.boolean().optional(),
    locationPhoneNumber: z
      .string()
      .refine((val) => isValidPhoneNumber(val))
      .optional(),
    locationLink: z.string().url().optional(), // URL validates as new URL() - which requires HTTPS:// In the input field
  })
);

const querySchema = z.object({
  fromSetup: z.literal("1").optional(),
  eventPage: z.string().optional(),
  teamId: z.union([z.string().transform((val) => +val), z.number()]).optional(),
  title: z.string().optional(),
  slug: z.string().optional(),
  length: z.union([z.string().transform((val) => +val), z.number()]).optional(),
  description: z.string().optional(),
  schedulingType: z.nativeEnum(SchedulingType).optional(),
  locations: z
    .string()
    .transform((jsonString) => locationFormSchema.parse(JSON.parse(jsonString)))
    .optional(),
});

export function CreateEventTypeDialog(_props: { profileOptions: ProfileOption[] }) {
  const { t, i18n } = useLocale();
  const [createError, setCreateError] = useState("");
  const router = useRouter();

  const {
    data: { teamId, fromSetup },
  } = useTypedQuery(querySchema);

  const onSuccessMutation = (eventType: EventType) => {
    router.replace(
      fromSetup === "1" && eventType.hidden
        ? "/studio"
        : `/event-types/${eventType.id}${teamId ? "?tabName=team" : ""}`
    );
    showToast(
      t("event_type_created_successfully", {
        eventTypeTitle: eventType.title,
      }),
      "success"
    );
  };

  const onErrorMutation = (err: string) => {
    const message = err.toLowerCase().includes("slug already exists")
      ? t("ux_slug_unavailable")
      : i18n.exists(err)
        ? t(err)
        : t("unexpected_error_try_again");
    setCreateError(message);
    showToast(message, "error");
  };

  const { createMutation } = useCreateEventType(onSuccessMutation, onErrorMutation);

  return (
    <Dialog
      name="new"
      clearQueryParamsOnClose={[
        "fromSetup",
        "eventPage",
        "type",
        "description",
        "title",
        "length",
        "slug",
        "locations",
      ]}>
      <DialogContent
        type="creation"
        enableOverflow
        title={teamId ? t("add_new_team_event_type") : t("add_new_event_type")}
        description={t("ux_setup_services_help")}>
        {teamId ? null : (
          <StudioServiceCreateForm
            pending={createMutation.isPending}
            serverError={createError}
            onCreate={(values) => {
              setCreateError("");
              createMutation.mutate(values);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
