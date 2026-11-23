"use client";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./studio-setup.module.css";

type Status = {
  revision: string;
  hours: { days: number[]; start: string; end: string }[];
  required: boolean;
  profileComplete: boolean;
  hoursComplete: boolean;
  hoursReviewed: boolean;
  serviceComplete: boolean;
  published: boolean;
  username: string | null;
  timeZone: string;
  scheduleId: number | null;
  services: { id: number; title: string; slug: string; hidden: boolean; ready: boolean }[];
};
export function StudioSetupView() {
  const { t, i18n } = useLocale();
  const lastRevision = useRef<string | undefined>(undefined);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/studio/setup", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const next: Status = await response.json();
      if (lastRevision.current !== next.revision) {
        setReviewed(false);
        setSelected([]);
        lastRevision.current = next.revision;
      }
      setStatus(next);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const refresh = () => {
      void load();
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);
  async function save(action: "confirm-hours" | "publish") {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/studio/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "publish"
            ? { action, revision: status?.revision, serviceIds: selected }
            : { action, revision: status?.revision }
        ),
      });
      if (!response.ok) throw new Error();
      setStatus(await response.json());
      setSelected([]);
      setReviewed(false);
    } catch {
      await load();
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!status)
    return (
      <div className={styles.panel} role="status">
        {error ? t("ux_setup_error") : t("loading")}
        {error && (
          <button type="button" onClick={() => void load()}>
            {t("retry")}
          </button>
        )}
      </div>
    );
  const completed = [
    status.profileComplete,
    status.hoursComplete && status.hoursReviewed,
    status.serviceComplete,
    status.published,
  ].filter(Boolean).length;
  const bookingUrl = status.username
    ? `${window.location.origin}/${encodeURIComponent(status.username)}`
    : null;
  return (
    <div className={styles.panel}>
      <header>
        <h1>{t(status.required ? "ux_setup_title" : "ux_setup_home")}</h1>
        <p>{t(status.published ? "ux_setup_online" : "ux_setup_intro")}</p>
        {!status.published && <p role="status">{t("ux_setup_progress", { done: completed, total: 4 })}</p>}
      </header>
      {error && <p role="alert">{t("ux_setup_error")}</p>}
      <div className={styles.cards}>
        <section>
          <h2>{t("ux_setup_profile")}</h2>
          <p>{t("ux_setup_profile_help")}</p>
          <a href="/studio/profile?fromSetup=1">{t("ux_setup_edit")}</a>
        </section>
        <section>
          <h2>{t("ux_setup_hours")}</h2>
          <p>{t("ux_setup_hours_help")}</p>
          <p>{status.timeZone}</p>
          <ul>
            {status.hours.map((row, index) => (
              <li key={index}>
                {row.days
                  .map((day) =>
                    new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" }).format(
                      new Date(Date.UTC(2026, 0, 4 + day))
                    )
                  )
                  .join(", ")}
                : {row.start}–{row.end}
              </li>
            ))}
          </ul>
          <a href={status.scheduleId ? `/availability/${status.scheduleId}` : "/availability"}>
            {t("ux_setup_edit")}
          </a>
          {status.hoursComplete && !status.hoursReviewed && (
            <button disabled={busy} type="button" onClick={() => void save("confirm-hours")}>
              {t("ux_setup_hours_confirm")}
            </button>
          )}
        </section>
        <section>
          <h2>{t(status.published ? "event_types_page_title" : "ux_setup_services")}</h2>
          <p>{t("ux_setup_services_help")}</p>
          <a href="/event-types?dialog=new&fromSetup=1">{t("ux_setup_new_service")}</a>
          <a href="/event-types">{t("ux_setup_edit")}</a>
        </section>
        <section>
          <h2>{t("ux_my_page")}</h2>
          <a href="/studio/page">{t("ux_setup_edit")}</a>
          {bookingUrl && (
            <a href={bookingUrl} target="_blank" rel="noreferrer">
              {t("ux_setup_open")}
            </a>
          )}
        </section>
      </div>
      {!status.published && (
        <section className={styles.publish}>
          <h2>{t("ux_setup_preview")}</h2>
          <p>{t("ux_setup_preview_help")}</p>
          {status.services.map((service) => (
            <label key={service.id}>
              <input
                type="checkbox"
                checked={selected.includes(service.id)}
                disabled={!service.ready || busy}
                onChange={(event) =>
                  setSelected((ids) =>
                    event.target.checked ? [...ids, service.id] : ids.filter((id) => id !== service.id)
                  )
                }
              />
              <span>
                {service.title}
                <small>{t(service.ready ? "ux_setup_ready_service" : "ux_setup_not_ready")}</small>
              </span>
              {status.username && (
                <a
                  href={`/${encodeURIComponent(status.username)}/${encodeURIComponent(service.slug)}`}
                  target="_blank"
                  rel="noreferrer">
                  {t("preview")}
                </a>
              )}
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(event) => setReviewed(event.target.checked)}
              disabled={busy}
            />
            {t("ux_preview_confirm")}
          </label>
          <button
            type="button"
            disabled={
              busy ||
              !reviewed ||
              !selected.length ||
              !status.profileComplete ||
              !status.hoursReviewed ||
              !status.hoursComplete
            }
            onClick={() => void save("publish")}>
            {t("ux_setup_publish")}
          </button>
        </section>
      )}
      {status.published && bookingUrl && (
        <section className={styles.publish}>
          <a href="/bookings/upcoming">{t("bookings")}</a>
          <button
            type="button"
            onClick={async () => {
              try {
                if (navigator.share) {
                  await navigator.share({ title: "Fixmit", url: bookingUrl });
                } else {
                  await navigator.clipboard.writeText(bookingUrl);
                }
              } catch {
                setError(true);
              }
            }}>
            {t("ux_setup_share")}
          </button>
          <a href={bookingUrl}>{t("ux_setup_open")}</a>
        </section>
      )}
    </div>
  );
}
