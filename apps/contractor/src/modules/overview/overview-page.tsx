import { useEffect, useState, type ReactNode } from "react";
import {
  PiCalendarBlank,
  PiChartBar,
  PiCheckCircle,
  PiClipboardText,
  PiHardHat,
  PiMapPin,
  PiSealCheckFill,
  PiStar,
  PiUsers,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { categories, categoryName } from "@/data/catalog";
import { money, type Language, type QuoteRequest } from "@/domain/types";
import type { EstimateWorkspace } from "@/domain/contractor-estimates";
import { apiRequest } from "@/lib/http";
import { copy } from "@/components/ecosystem/primitives";
import { contractorPipeline } from "../operations/contractor-pipeline";
import "./contractor-overview.css";

const base = "#/workspace/contractor";
const day = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(date + "T12:00:00")
    : new Date(date);

function Summary({
  title,
  href,
  link,
  children,
}: {
  title: string;
  href?: string;
  link?: string;
  children: ReactNode;
}) {
  return (
    <section className="contractor-summary-card">
      <header>
        <h2>{title}</h2>
        {href && (
          <a href={base + href}>
            {link} <span aria-hidden="true">›</span>
          </a>
        )}
      </header>
      {children}
    </section>
  );
}

function Thumbnail({ request }: { request?: QuoteRequest }) {
  const src = categories.find(
    (category) => category.id === request?.categoryId,
  )?.image;
  return src ? (
    <img className="co-thumbnail" src={src} alt="" />
  ) : (
    <span className="co-thumbnail co-placeholder" aria-hidden="true">
      <PiHardHat />
    </span>
  );
}

export function OverviewPage({ language }: { language: Language }) {
  const { state, professionalId } = useStore();
  const { user } = useAuth();
  const t = copy(language);
  const person = state.professionals.find((p) => p.id === professionalId);
  const [pendingValuations, setPendingValuations] = useState<number>();
  const [reviewCount, setReviewCount] = useState<number>();
  const canReadEstimates = user?.professionalId === professionalId;
  useEffect(() => {
    let current = true;
    setPendingValuations(undefined);
    setReviewCount(undefined);
    if (canReadEstimates) {
      void apiRequest<EstimateWorkspace>("/api/contractor/estimates")
        .then(({ estimates }) => {
          if (current)
            setPendingValuations(
              estimates.reduce(
                (sum, estimate) =>
                  sum +
                  estimate.valuations.filter(
                    ({ status }) => status === "submitted",
                  ).length,
                0,
              ),
            );
        })
        .catch(() => {});
    }
    void apiRequest<{ reviews: unknown[] }>(
      "/api/reviews?professional=" + encodeURIComponent(professionalId),
    )
      .then(({ reviews }) => {
        if (current) setReviewCount(reviews.length);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [canReadEstimates, professionalId]);

  if (!person)
    return (
      <p role="status">
        {t(
          "Cargando tu ficha profesional…",
          "Loading your professional profile…",
        )}
      </p>
    );
  const { leads, projects, proposals, related } = contractorPipeline(
    state,
    professionalId,
  );
  const requests = new Map(related.map((request) => [request.id, request]));
  const active = projects.filter(({ status }) => status === "active");
  const completed = projects.length - active.length;
  const accepted = proposals.filter(
    ({ status }) => status === "accepted",
  ).length;
  const decided = proposals.filter(
    ({ status }) => status !== "submitted",
  ).length;
  const ratingsCoverage =
    completed && reviewCount !== undefined && reviewCount <= completed
      ? Math.round((reviewCount / completed) * 100) + "%"
      : "—";
  const durations = proposals.flatMap((proposal) => {
    const request = requests.get(proposal.requestId);
    const diff = request
      ? Date.parse(proposal.createdAt) - Date.parse(request.createdAt)
      : NaN;
    return diff >= 0 ? [diff / 86_400_000] : [];
  });
  const recentLeads = [...leads]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
  const recentEstimates = [...proposals]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const agenda = related
    .filter(
      (request) =>
        request.status !== "cancelled" &&
        request.date >= today &&
        Number.isFinite(day(request.date).getTime()),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);
  const date = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
  });
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const rating = person.rating > 0 ? number.format(person.rating) : "—";
  const name = user?.name || person.name;
  const metrics = [
    [PiUsers, leads.length, t("Leads por cotizar", "Unquoted leads"), "/leads"],
    [
      PiClipboardText,
      proposals.filter((proposal) => proposal.status === "submitted").length,
      t("Cotizaciones activas", "Active estimates"),
      "/proposals",
    ],
    [
      PiHardHat,
      active.length,
      t("Proyectos en ejecución", "Projects in progress"),
      "/projects",
    ],
    [
      PiChartBar,
      pendingValuations ?? "—",
      t("Valuaciones en revisión", "Valuations in review"),
      "/valuations",
    ],
    [
      PiStar,
      rating,
      t("Calificación del perfil", "Profile rating"),
      "/reviews",
    ],
    [
      PiCheckCircle,
      ratingsCoverage,
      t("Proyectos calificados", "Projects reviewed"),
      "/reviews",
    ],
  ] as const;

  return (
    <div className="contractor-overview">
      <section className="co-hero">
        <div>
          <h2>
            {t("Hola, ", "Hello, ")}
            {name}
          </h2>
          <p>
            {person.name === name
              ? categoryName(person.categoryId, language)
              : person.name}{" "}
            {person.credentials.some((c) => c.status === "verified") && (
              <PiSealCheckFill
                role="img"
                aria-label={t("Credencial verificada", "Verified credential")}
              />
            )}
          </p>
          <span>
            {t(
              "Consulta tus oportunidades, cotizaciones y proyectos.",
              "Review your opportunities, estimates and projects.",
            )}
          </span>
        </div>
      </section>

      <div className="co-metrics">
        {metrics.map(([Icon, value, label, href]) => (
          <a href={base + href} key={label}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{value}</strong>
              {label}
            </span>
          </a>
        ))}
      </div>

      <div className="co-primary-grid">
        <Summary
          title={t("Oportunidades recientes", "Recent opportunities")}
          href="/leads"
          link={t("Ver leads", "View leads")}
        >
          {recentLeads.length ? (
            <ul>
              {recentLeads.map((request) => (
                <li className="co-row" key={request.id}>
                  <Thumbnail request={request} />
                  <div>
                    <strong>{request.title}</strong>
                    <small>
                      <PiMapPin aria-hidden="true" />
                      {request.location}
                      {Number.isFinite(day(request.createdAt).getTime()) &&
                        " · " + date.format(day(request.createdAt))}
                    </small>
                  </div>
                  <a
                    className="co-row-link"
                    href={base + "/requests/" + encodeURIComponent(request.id)}
                    aria-label={t("Ver lead: ", "View lead: ") + request.title}
                  >
                    {t("Ver lead", "View lead")}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="co-empty">
              {t(
                "No hay oportunidades pendientes por cotizar.",
                "No opportunities awaiting an estimate.",
              )}
            </p>
          )}
        </Summary>

        <Summary
          title={t("Mis proyectos en ejecución", "My projects in progress")}
          href="/projects"
          link={t("Ver proyectos", "View projects")}
        >
          {active.length ? (
            <ul>
              {active.slice(0, 3).map((project) => {
                const progress = project.milestones.length
                  ? Math.round(
                      (100 *
                        project.milestones.filter((milestone) => milestone.done)
                          .length) /
                        project.milestones.length,
                    )
                  : undefined;
                return (
                  <li className="co-row" key={project.id}>
                    <Thumbnail request={requests.get(project.requestId)} />
                    <div>
                      <a
                        className="co-project"
                        href={
                          base + "/projects/" + encodeURIComponent(project.id)
                        }
                      >
                        {project.title}
                      </a>
                      {progress !== undefined && (
                        <>
                          <small>
                            {t("Avance", "Progress")} · {progress}%
                          </small>
                          <progress
                            value={progress}
                            max={100}
                            aria-label={
                              t("Avance de ", "Progress of ") + project.title
                            }
                          />
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="co-empty">
              {t(
                "Tus proyectos activos aparecerán aquí.",
                "Your active projects will appear here.",
              )}
            </p>
          )}
        </Summary>
      </div>

      <div className="co-secondary-grid">
        <Summary
          title={t("Cotizaciones y APU", "Estimates and unit prices")}
          href="/proposals"
          link={t("Ver cotizaciones", "View estimates")}
        >
          {recentEstimates.length ? (
            <ul>
              {recentEstimates.map((proposal) => (
                <li className="co-row" key={proposal.id}>
                  <div>
                    <a
                      className="co-project"
                      href={
                        base +
                        "/proposals?" +
                        new URLSearchParams({ request: proposal.requestId })
                      }
                    >
                      {requests.get(proposal.requestId)?.title ||
                        t("Cotización", "Estimate")}
                    </a>
                    <small>{money(proposal.amount, language, 2)}</small>
                  </div>
                  <span className="co-status" data-status={proposal.status}>
                    {proposal.status === "accepted"
                      ? t("Aceptada", "Accepted")
                      : proposal.status === "declined"
                        ? t("Cerrada", "Closed")
                        : proposal.ownerReview?.decision === "changes"
                          ? t("Cambios solicitados", "Changes requested")
                          : t("Enviada", "Sent")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="co-empty">
              {t(
                "Aún no has enviado cotizaciones.",
                "You have not sent any estimates yet.",
              )}
            </p>
          )}
        </Summary>

        <Summary
          title={t("Próximas fechas", "Upcoming dates")}
          href="/agenda"
          link={t("Ver agenda", "View schedule")}
        >
          {agenda.length ? (
            <ul>
              {agenda.map((request) => (
                <li className="co-row" key={request.id}>
                  <time className="co-date" dateTime={request.date}>
                    <PiCalendarBlank aria-hidden="true" />
                    {date.format(day(request.date))}
                  </time>
                  <div>
                    <a
                      className="co-project"
                      href={
                        base + "/requests/" + encodeURIComponent(request.id)
                      }
                    >
                      {request.title}
                    </a>
                    <small>{t("Fecha solicitada", "Requested date")}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="co-empty">
              {t(
                "No hay fechas solicitadas próximamente.",
                "No upcoming requested dates.",
              )}
            </p>
          )}
        </Summary>

        <Summary title={t("Mi desempeño", "My performance")}>
          <dl className="co-performance">
            {(
              [
                [t("Calificación del perfil", "Profile rating"), rating],
                [t("Proyectos completados", "Completed projects"), completed],
                [
                  t("Tasa de aceptación", "Acceptance rate"),
                  decided ? Math.round((accepted / decided) * 100) + "%" : "—",
                ],
                [
                  t("Tiempo medio de cotización", "Average time to estimate"),
                  durations.length
                    ? number.format(
                        durations.reduce((sum, value) => sum + value, 0) /
                          durations.length,
                      ) +
                      " " +
                      t("días", "days")
                    : "—",
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </Summary>
      </div>
    </div>
  );
}
