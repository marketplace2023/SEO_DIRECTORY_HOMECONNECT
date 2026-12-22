import { useEffect, useState } from "react";
import { PiBell } from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import {
  credentialAlerts,
  credentialDecisionLabel,
} from "@/domain/credentials";
import { defaultContractorPreferences } from "@/domain/contractor-settings";
import { allows } from "@/domain/contractor-team";
import {
  invoiceBalance,
  type EstimateWorkspace,
} from "@/domain/contractor-estimates";
import { allowedRequests, useStore } from "@/domain/store";
import type { ContractorLeads } from "@/domain/contractor-leads";
import type { Language } from "@/domain/types";
import { useAuth } from "@/auth/auth-provider";
import { isUnreadMessage } from "@/domain/notifications";
import { apiRequest } from "@/lib/http";
import { SessionPortalLink } from "@/auth/session-portal-link";
import "@/styles/contractor-notices.css";

const base = "/workspace/contractor/";
type Notice = { id: string; name: string; detail: string; href: string };
export function ContractorNotices({
  language,
  today,
  onOpen,
  marketplace = false,
}: {
  language: Language;
  today: string;
  onOpen?: () => void;
  marketplace?: boolean;
}) {
  const t = copy(language);
  const { user } = useAuth();
  const { state, professionalId: selectedProfessional } = useStore();
  const professionalId = marketplace ? user?.professionalId ?? "" : selectedProfessional;
  const [open, setOpen] = useState(false);
  const [invoiceNotes, setInvoiceNotes] = useState<Notice[]>([]);
  const [visitNotes, setVisitNotes] = useState<Notice[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const settings = user?.contractorPreferences ?? defaultContractorPreferences;
  const flags = settings.notices;
  const billing = flags.billing && allows(user, "billing");
  const agenda = flags.visits && settings.reminders && allows(user, "agenda");
  useEffect(() => {
    if (!open || !settings.inApp || user?.professionalId !== professionalId)
      return;
    let active = true;
    setUnavailable(false);
    const fail = () => {
      if (active) setUnavailable(true);
    };
    if (billing)
      void apiRequest<EstimateWorkspace>("/api/contractor/estimates")
        .then((data) => {
          const horizon =
            new Date(today + "T00:00:00Z").getTime() + 7 * 86_400_000;
          const rows = data.estimates.flatMap((estimate) =>
            (estimate.invoices ?? [])
              .filter(
                (invoice) =>
                  invoiceBalance(invoice) > 0 &&
                  invoice.dueDate &&
                  Date.parse(invoice.dueDate) <= horizon,
              )
              .map((invoice) => ({
                id: invoice.id,
                name: invoice.number + " · " + estimate.title,
                detail:
                  (invoice.dueDate! < today
                    ? copy(language)("Vencida", "Overdue")
                    : copy(language)("Vence", "Due")) +
                  " · " +
                  invoice.dueDate,
                href:
                  base + "billing?estimate=" + encodeURIComponent(estimate.id),
              })),
          );
          if (active) setInvoiceNotes(rows.slice(0, 5));
        })
        .catch(fail);
    if (agenda)
      void apiRequest<ContractorLeads>(
        "/api/contractor/leads?" +
          new URLSearchParams({ professional: professionalId }),
      )
        .then((data) => {
          const horizon =
            new Date(today + "T00:00:00Z").getTime() + 7 * 86_400_000;
          const relevant = (item: {
            date: string;
            status?: string;
            reminder?: number;
          }) =>
            item.date >= today &&
            Date.parse(item.date) <= horizon &&
            Boolean(item.reminder) &&
            (item.status ?? "scheduled") === "scheduled";
          const rows = [
            ...data.activities
              .filter(relevant)
              .map((item) => ({ ...item, label: item.title })),
            ...data.records.flatMap(({ visit, requestId }) =>
              visit && relevant(visit)
                ? [
                    {
                      ...visit,
                      id: "visit-" + requestId,
                      label:
                        state.requests.find((item) => item.id === requestId)
                          ?.title ||
                        copy(language)("Visita técnica", "Site visit"),
                    },
                  ]
                : [],
            ),
          ];
          if (active)
            setVisitNotes(
              rows
                .sort((a, b) =>
                  (a.date + a.time).localeCompare(b.date + b.time),
                )
                .slice(0, 5)
                .map((item) => ({
                  id: item.id,
                  name: item.label,
                  detail: item.date + " · " + item.time,
                  href:
                    base +
                    "agenda?" +
                    new URLSearchParams({ date: item.date, activity: item.id }),
                })),
            );
        })
        .catch(fail);
    return () => {
      active = false;
    };
  }, [
    open,
    settings.inApp,
    billing,
    agenda,
    today,
    user?.professionalId,
    professionalId,
    language,
  ]);
  if (!settings.inApp && !marketplace) return null;
  const recent = (value: string) =>
    Date.parse(value) > Date.now() - 7 * 86_400_000;
  const person = state.professionals.find((item) => item.id === professionalId);
  const licenses =
    flags.credentials && allows(user, "credentials")
      ? credentialAlerts(
          person?.credentials ?? [],
          today,
          state.credentialAlertDays,
        )
          .slice(0, 4)
          .map((item) => ({
            id: item.id,
            name: item.name[language],
            detail:
              t("Vencimiento", "Expiry") + " · " + item.details!.expiresOn,
            href:
              base +
              "credentials?" +
              new URLSearchParams({ document: item.id }),
          }))
      : [];
  const decisions =
    flags.credentials && allows(user, "credentials")
      ? (person?.credentials ?? [])
          .flatMap((item) =>
            item.review && recent(item.review.at)
              ? [
                  {
                    id: item.id + ":" + item.review.at,
                    name: item.name[language],
                    detail: credentialDecisionLabel(
                      item.review.decision,
                      language,
                    ),
                    href:
                      base +
                      "credentials?" +
                      new URLSearchParams({ document: item.id }),
                  },
                ]
              : [],
          )
          .slice(0, 6)
      : [];
  const requested =
    flags.leads && allows(user, "requests")
      ? allowedRequests(state, professionalId)
          .filter(
            (item) =>
              recent(item.createdAt) &&
              item.status === "open" &&
              !state.proposals.some(
                (quote) =>
                  quote.requestId === item.id &&
                  quote.professionalId === professionalId,
              ),
          )
          .slice(0, 4)
          .map((item) => ({
            id: item.id,
            name: item.title,
            detail: t("Solicitud disponible", "Available request"),
            href: base + "requests/" + encodeURIComponent(item.id),
          }))
      : [];
  const projects =
    flags.projects && allows(user, "projects")
      ? state.projects
          .flatMap((item) =>
            item.professionalId === professionalId &&
            item.updates?.some((update) => recent(update.editedAt ?? update.at))
              ? [
                  {
                    id: item.id,
                    name: item.title,
                    detail: t("Avance reciente", "Recent progress"),
                    href: base + "projects/" + encodeURIComponent(item.id),
                  },
                ]
              : [],
          )
          .slice(0, 4)
      : [];
  const messages =
    flags.messages && allows(user, "crm")
      ? state.messages
          .filter(
            (message) =>
              message.professionalId === professionalId &&
              isUnreadMessage(message, "contractor", user?.id),
          )
          .slice(-4)
          .reverse()
          .map((message) => ({
            id: message.id,
            name:
              message.ownerName ||
              t("Mensaje de un cliente", "Customer message"),
            detail: message.text.slice(0, 100),
            href:
              base +
              "messages?" +
              new URLSearchParams({ owner: message.ownerId ?? "demo-owner" }),
          }))
      : [];
  const rows = !settings.inApp ? [] : [
    ...decisions,
    ...licenses,
    ...(billing ? invoiceNotes : []),
    ...(agenda ? visitNotes : []),
    ...messages,
    ...requested,
    ...projects,
  ];
  return (
    <details
      className="contractor-alert-menu"
      open={open}
      onToggle={(event) => {
        const isOpen = event.currentTarget.open;
        setOpen(isOpen);
        if (isOpen) onOpen?.();
      }}
    >
      <summary aria-label={marketplace ? t("Notificaciones", "Notifications") : t("Alertas del panel", "Dashboard alerts")}>
        <PiBell aria-hidden="true" />
        {marketplace && rows.length > 0 && (
          <span className="header-action-count" aria-hidden="true">{rows.length}</span>
        )}
      </summary>
      <div>
        <strong>{t("Alertas del panel", "Dashboard alerts")}</strong>
        {rows.length ? (
          <ul>
            {rows.map((item) => (
              <li key={item.href + item.id}>
                <SessionPortalLink target="contractor" route={item.href} language={language}
                  onClick={() => { if (!marketplace) setOpen(false); }}>
                  <b>{item.name}</b>
                  <span>{item.detail}</span>
                </SessionPortalLink>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("No hay alertas recientes.", "No recent alerts.")}</p>
        )}
        {unavailable && (
          <p>
            {t(
              "Algunas alertas no se pudieron cargar.",
              "Some alerts could not be loaded.",
            )}
          </p>
        )}
      </div>
    </details>
  );
}
