import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  PiArrowRight,
  PiCalendarBlank,
  PiChatCircleDots,
  PiCheckCircleFill,
  PiClipboardText,
  PiEnvelopeSimple,
  PiHardHat,
  PiHouse,
  PiMagnifyingGlass,
  PiStack,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { consumerNotifications } from "@/domain/notifications";
import { money, type Language } from "@/domain/types";
import { navigate } from "@/lib/navigation";
import { copy } from "./primitives";
import "./owner-overview.css";

const owner = "#/workspace/owner/";
function ActivityCard({
  title,
  icon: Icon,
  href,
  link,
  children,
}: {
  title: string;
  icon: IconType;
  href: string;
  link: string;
  children: ReactNode;
}) {
  return (
    <section className="owner-activity-card">
      <header>
        <Icon aria-hidden="true" />
        <h3>{title}</h3>
        <a href={href}>{link} ›</a>
      </header>
      <div className="owner-activity-list">{children}</div>
    </section>
  );
}
export function OwnerOverview({ language }: { language: Language }) {
  const { state } = useStore(),
    { user } = useAuth(),
    t = copy(language);
  if (!user) return null;
  const requests = state.requests.filter((r) => r.ownerId === user.id),
    byId = new Map(requests.map((r) => [r.id, r]));
  const projects = state.projects.filter((p) => byId.has(p.requestId)),
    active = projects.filter((p) => p.status === "active");
  const quotes = state.proposals
    .filter((q) => byId.has(q.requestId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const notices = consumerNotifications(state, user.id, user.settings?.notices);
  const lastMessages = new Map<string, (typeof state.messages)[number]>();
  for (const m of state.messages) {
    if ((m.ownerId || "demo-owner") !== user.id) continue;
    const prev = lastMessages.get(m.professionalId);
    if (!prev || m.createdAt > prev.createdAt)
      lastMessages.set(m.professionalId, m);
  }
  const pending = [...lastMessages.values()].filter(
    (m) => m.sender === "contractor",
  ).length;
  const now = new Date(),
    today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  const upcoming = requests
    .filter((r) => r.date >= today && r.status !== "cancelled")
    .sort((a, b) => a.date.localeCompare(b.date));
  const person = (id: string) => state.professionals.find((p) => p.id === id);
  const metrics = [
    {
      icon: PiClipboardText,
      value: requests.filter((r) => r.status === "open").length,
      label: t("Solicitudes activas", "Active requests"),
      path: "requests",
    },
    {
      icon: PiStack,
      value: quotes.length,
      label: t("Presupuestos recibidos", "Estimates received"),
      path: "quotes",
    },
    {
      icon: PiHardHat,
      value: active.length,
      label: t("Proyectos en curso", "Active projects"),
      path: "projects",
    },
    {
      icon: PiEnvelopeSimple,
      value: pending,
      label: t("Chats por responder", "Chats awaiting reply"),
      path: "messages",
    },
  ];
  const all = t("Ver todos", "View all");
  return (
    <div className="owner-overview">
      <form
        className="owner-finder"
        role="search"
        aria-label={t("Buscar contratistas", "Find contractors")}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget),
            params = new URLSearchParams();
          for (const key of ["q", "city"]) {
            const value = String(form.get(key) || "").trim();
            if (value) params.set(key, value);
          }
          navigate("/workspace/owner/search", params);
        }}
      >
        <PiHouse aria-hidden="true" />
        <input
          name="q"
          aria-label={t("Especialidad o contratista", "Trade or contractor")}
          placeholder={t(
            "Buscar contratistas o servicios",
            "Search contractors or services",
          )}
        />
        <input
          name="city"
          aria-label={t("Ciudad", "City")}
          placeholder={t("Ciudad", "City")}
        />
        <button aria-label={t("Buscar", "Search")}>
          <PiMagnifyingGlass />
        </button>
      </form>
      <section className="owner-hero">
        <div>
          <h2>
            {t("Hola, ", "Hello, ")}
            {user.name.trim().split(/\s+/)[0]} 👋
          </h2>
          <p>
            {t(
              "Gestiona las solicitudes, presupuestos y proyectos de tu hogar.",
              "Manage your home service requests, estimates and projects.",
            )}
          </p>
          <a href={owner + "requests?new=1"}>
            {t("Solicitar nuevo servicio", "Request a new service")}{" "}
            <PiArrowRight />
          </a>
        </div>
        <ul>
          {[
            [t("Comparar contratistas", "Compare contractors"), "compare"],
            [t("Ver presupuestos", "View estimates"), "quotes"],
            [t("Seguir mis proyectos", "Track my projects"), "projects"],
            [t("Consultar documentos", "Browse documents"), "documents"],
          ].map(([label, path]) => (
            <li key={path}>
              <a href={owner + path}>
                <PiCheckCircleFill />
                {label}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <div className="owner-metrics">
        {metrics.map(({ icon: Icon, value, label, path }) => (
          <a href={owner + path} key={path}>
            <Icon />
            <span>
              <strong>{value}</strong>
              {label}
            </span>
          </a>
        ))}
      </div>
      <div className="owner-activity-grid">
        <ActivityCard
          title={t("Mis proyectos", "My projects")}
          icon={PiStack}
          href={owner + "projects"}
          link={all}
        >
          {projects.length ? (
            [...active, ...projects.filter((p) => p.status !== "active")]
              .slice(0, 3)
              .map((p) => {
                const progress = p.milestones.length
                  ? Math.round(
                      (100 * p.milestones.filter((m) => m.done).length) /
                        p.milestones.length,
                    )
                  : null;
                return (
                  <a
                    className="owner-summary-row"
                    key={p.id}
                    href={owner + "projects/" + p.id}
                  >
                    <PiHouse />
                    <div>
                      <strong>{p.title}</strong>
                      <small>
                        {byId.get(p.requestId)?.location} ·{" "}
                        {p.status === "active"
                          ? t("En curso", "In progress")
                          : t("Completado", "Completed")}
                      </small>
                      {progress !== null && (
                        <>
                          <small>
                            {t("Avance", "Progress")} · {progress}%
                          </small>
                          <progress
                            value={progress}
                            max={100}
                            aria-label={t(
                              "Avance del proyecto",
                              "Project progress",
                            )}
                          />
                        </>
                      )}
                    </div>
                  </a>
                );
              })
          ) : (
            <p>
              {t(
                "Tus proyectos aparecerán aquí cuando aceptes un presupuesto.",
                "Your projects will appear here when you accept an estimate.",
              )}
            </p>
          )}
        </ActivityCard>
        <ActivityCard
          title={t("Próximas fechas", "Upcoming dates")}
          icon={PiCalendarBlank}
          href={owner + "agenda"}
          link={t("Ver agenda", "View schedule")}
        >
          {upcoming.length ? (
            upcoming.slice(0, 3).map((r) => (
              <a
                className="owner-summary-row"
                href={owner + "requests/" + r.id}
                key={r.id}
              >
                <time dateTime={r.date}>
                  {new Date(r.date + "T12:00:00").toLocaleDateString(language, {
                    month: "short",
                    day: "numeric",
                  })}
                </time>
                <div>
                  <strong>{r.title}</strong>
                  <small>
                    {t("Fecha solicitada", "Requested date")} · {r.location}
                  </small>
                </div>
              </a>
            ))
          ) : (
            <p>
              {t(
                "No tienes solicitudes con fechas próximas.",
                "You have no upcoming request dates.",
              )}
            </p>
          )}
        </ActivityCard>
        <ActivityCard
          title={t("Presupuestos recibidos", "Estimates received")}
          icon={PiClipboardText}
          href={owner + "quotes"}
          link={all}
        >
          {quotes.length ? (
            quotes.slice(0, 3).map((q) => (
              <a
                className="owner-summary-row"
                key={q.id}
                href={owner + "requests/" + q.requestId}
              >
                {person(q.professionalId)?.img && (
                  <img src={person(q.professionalId)?.img} alt="" />
                )}
                <div>
                  <strong>
                    {person(q.professionalId)?.name ||
                      t("Contratista", "Contractor")}
                  </strong>
                  <small>{byId.get(q.requestId)?.title}</small>
                </div>
                <b>{money(q.amount, language, 2)}</b>
              </a>
            ))
          ) : (
            <p>
              {t(
                "Aquí podrás revisar las propuestas de tus contratistas.",
                "Estimates from your contractors will appear here.",
              )}
            </p>
          )}
        </ActivityCard>
        <ActivityCard
          title={t("Mensajes y notificaciones", "Messages and notifications")}
          icon={PiChatCircleDots}
          href="#/notifications"
          link={t("Ver todas", "View all")}
        >
          {notices.length ? (
            notices.slice(0, 3).map((n) => (
              <a
                className="owner-summary-row"
                key={n.kind + n.id}
                href={n.href}
              >
                {n.kind === "message" ? (
                  <PiEnvelopeSimple />
                ) : (
                  <PiClipboardText />
                )}
                <div>
                  <strong>
                    {n.kind === "message"
                      ? person(n.professionalId)?.name
                      : t("Presupuesto recibido", "Estimate received")}
                  </strong>
                  <small>{n.text}</small>
                </div>
                <small>
                  {new Date(n.at).toLocaleDateString(language, {
                    day: "numeric",
                    month: "short",
                  })}
                </small>
              </a>
            ))
          ) : (
            <p>
              {t(
                "Tus mensajes y avisos de presupuestos aparecerán aquí.",
                "Your messages and estimate notifications will appear here.",
              )}
            </p>
          )}
        </ActivityCard>
      </div>
      <div className="eco-actions">
        <a className="text-link" href={owner + "support"}>
          {t("Ayuda y soporte", "Help and support")}
        </a>
        <a className="text-link" href={owner + "coverage"}>
          {t("Cobertura", "Coverage")}
        </a>
      </div>
    </div>
  );
}
