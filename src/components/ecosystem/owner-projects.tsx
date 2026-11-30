import { useState } from "react";
import {
  PiStack,
  PiHardHat,
  PiCheckCircle,
  PiSquaresFour,
  PiList,
  PiMapPin,
  PiCalendarBlank,
  PiUser,
  PiClock,
  PiCaretRight,
  PiChatCircleDots,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { categories } from "@/data/catalog";
import type { Language, Project } from "@/domain/types";
import { copy, Empty } from "./primitives";
import "./owner-projects.css";

type Phase = "active" | "progress" | "completed";
function phase(p: Project): Phase {
  if (p.status === "completed") return "completed";
  return p.milestones.some((m) => m.done) ? "progress" : "active";
}
export function OwnerProjects({ language }: { language: Language }) {
  const { state } = useStore(),
    t = copy(language);
  const [filter, setFilter] = useState<Phase | "all">("all"),
    [view, setView] = useState<"cards" | "list">("cards");
  const phases = [
    {
      id: "active",
      label: t("Activos", "Active"),
      badge: t("Activo", "Active"),
      icon: PiStack,
    },
    {
      id: "progress",
      label: t("En curso", "In progress"),
      badge: t("En curso", "In progress"),
      icon: PiHardHat,
    },
    {
      id: "completed",
      label: t("Finalizados", "Completed"),
      badge: t("Finalizado", "Completed"),
      icon: PiCheckCircle,
    },
  ] as const;
  const counts = {
    all: state.projects.length,
    active: 0,
    progress: 0,
    completed: 0,
  };
  for (const p of state.projects) counts[phase(p)]++;
  const visible = state.projects.filter(
    (p) => filter === "all" || phase(p) === filter,
  );
  return (
    <section className="owner-projects">
      <header className="op-head">
        <div>
          <h2>
            <PiStack />
            {t("Mis proyectos", "My projects")}
          </h2>
          <p>
            {t(
              "Consulta el avance de tus obras y sus próximos hitos.",
              "Track your projects and their upcoming milestones.",
            )}
          </p>
        </div>
        <div className="op-counts">
          {phases.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              <Icon />
              <span>
                <b>{counts[id]}</b>
                {label}
              </span>
            </button>
          ))}
        </div>
      </header>
      <div className="op-tools">
        <div
          role="group"
          aria-label={t("Filtrar por estado", "Filter by status")}
        >
          {[{ id: "all", label: t("Todos", "All") } as const, ...phases].map(
            ({ id, label }) => (
              <button
                key={id}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {label} ({counts[id]})
              </button>
            ),
          )}
        </div>
        <div role="group" aria-label={t("Presentación", "Layout")}>
          {(
            [
              ["cards", PiSquaresFour, t("Tarjetas", "Cards")],
              ["list", PiList, t("Lista", "List")],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </div>
      {visible.length ? (
        <div className="op-grid" data-view={view}>
          {visible.map((p) => {
            const request = state.requests.find((r) => r.id === p.requestId),
              quote = state.proposals.find((q) => q.id === p.proposalId),
              person = state.professionals.find(
                (x) => x.id === p.professionalId,
              );
            const category = categories.find(
                (c) => c.id === request?.categoryId,
              ),
              status = phase(p),
              done = p.milestones.filter((m) => m.done).length;
            const progress =
              p.status === "completed"
                ? 100
                : p.milestones.length
                  ? Math.round((100 * done) / p.milestones.length)
                  : null;
            const href =
              "#/workspace/owner/projects/" + encodeURIComponent(p.id);
            return (
              <article key={p.id}>
                <div className="op-photo">
                  {category && (
                    <img src={category.image} alt="" loading="lazy" />
                  )}
                  <span data-state={status}>
                    {phases.find((x) => x.id === status)?.badge}
                  </span>
                </div>
                <div className="op-info">
                  <h3>
                    <a href={href}>
                      {p.title}
                      <PiCaretRight />
                    </a>
                  </h3>
                  {request?.location && (
                    <small>
                      <PiMapPin />
                      {request.location}
                    </small>
                  )}
                  <div className="op-progress">
                    <b>
                      {t("Avance", "Progress")} ·{" "}
                      {progress === null
                        ? t("Sin hitos", "No milestones")
                        : progress + "%"}
                    </b>
                    {progress !== null && (
                      <progress
                        max={100}
                        value={progress}
                        aria-label={t(
                          "Avance del proyecto",
                          "Project progress",
                        )}
                      />
                    )}
                  </div>
                  <div className="op-meta">
                    {request?.date && (
                      <span>
                        <PiCalendarBlank />
                        <small>
                          {t("Fecha deseada", "Requested date")}
                          <strong>
                            {new Intl.DateTimeFormat(language, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              timeZone: "UTC",
                            }).format(new Date(request.date))}
                          </strong>
                        </small>
                      </span>
                    )}
                    {quote && (
                      <span>
                        <PiClock />
                        <small>
                          {t("Plazo estimado", "Estimated duration")}
                          <strong>
                            {quote.days} {t("días", "days")}
                          </strong>
                        </small>
                      </span>
                    )}
                    {person && (
                      <span>
                        <PiUser />
                        <small>
                          {t("Contratista", "Contractor")}
                          <strong>{person.name}</strong>
                        </small>
                      </span>
                    )}
                  </div>
                  <div className="op-links">
                    <a href={href}>{t("Ver proyecto", "View project")} →</a>
                    {person && (
                      <a
                        href={
                          "#/workspace/owner/messages?" +
                          new URLSearchParams({ professional: person.id })
                        }
                      >
                        <PiChatCircleDots />
                        {t("Contactar", "Contact")}
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title={
            counts.all
              ? t(
                  "No hay proyectos con este estado",
                  "No projects with this status",
                )
              : t("Aún no tienes proyectos", "No projects yet")
          }
          description={
            counts.all
              ? undefined
              : t(
                  "Cuando aceptes un presupuesto, podrás seguir aquí los hitos de la obra.",
                  "Accept an estimate to track the project's milestones here.",
                )
          }
        >
          {counts.all ? (
            <button onClick={() => setFilter("all")}>
              {t("Mostrar todos", "Show all")}
            </button>
          ) : (
            <a href="#/workspace/owner/quotes">
              {t("Ver presupuestos", "View estimates")} →
            </a>
          )}
        </Empty>
      )}
    </section>
  );
}
