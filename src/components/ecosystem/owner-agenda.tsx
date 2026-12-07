import { useEffect, useState, type FormEvent } from "react";
import {
  PiCalendarBlank,
  PiHardHat,
  PiFlag,
  PiClock,
  PiCaretLeft,
  PiCaretRight,
  PiPlus,
  PiMapPin,
  PiPencilSimple,
  PiCalendarPlus,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { copy } from "./primitives";
import { downloadDocument } from "@/lib/contractor-documents";
import "./owner-agenda.css";

const kinds = ["visit", "meeting", "work", "delivery", "other"] as const;
type Kind = (typeof kinds)[number];
type Activity = {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  kind: Kind;
  location: string;
  requestId: string;
  reminder: string;
};
const dayKey = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const dateOf = (s: string) => new Date(s + "T12:00:00");
function shift(d: Date, days: number) {
  const n = new Date(d);
  n.setDate(n.getDate() + days);
  return n;
}
function monday(d: Date) {
  return shift(d, -((d.getDay() + 6) % 7));
}
function blank(date: string): Activity {
  return {
    id: crypto.randomUUID(),
    title: "",
    date,
    start: "09:00",
    end: "10:00",
    kind: "visit",
    location: "",
    requestId: "",
    reminder: "",
  };
}
function read(key: string): Activity[] {
  const data: unknown = JSON.parse(localStorage.getItem(key) || "[]");
  if (!Array.isArray(data)) throw Error();
  return data;
}
function exportEvent(a: Activity) {
  const esc = (s: string) =>
    s
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  const time = (s: string) =>
    a.date.replaceAll("-", "") + "T" + s.replace(":", "") + "00";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Home Connect//Agenda//ES",
    "BEGIN:VEVENT",
    "UID:" + a.id + "@homeconnect",
    "DTSTAMP:" +
      new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, ""),
    "SUMMARY:" + esc(a.title),
    "LOCATION:" + esc(a.location),
    "DTSTART:" + time(a.start),
    "DTEND:" + time(a.end),
    ...(a.reminder
      ? [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          "DESCRIPTION:" + esc(a.title),
          "TRIGGER:-PT" + a.reminder + "M",
          "END:VALARM",
        ]
      : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  downloadDocument(
    new Blob([lines.join("\r\n") + "\r\n"], {
      type: "text/calendar;charset=utf-8",
    }),
    "home-connect-" + a.id + ".ics",
  );
}
export function OwnerAgenda({
  ownerId,
  language,
}: {
  ownerId: string;
  language: Language;
}) {
  const { state } = useStore(),
    t = copy(language),
    today = dayKey(new Date());
  const key =
    "home-connect.agenda." +
    JSON.stringify([
      localStorage.getItem("servinexo.demo-session") || "default",
      ownerId,
    ]);
  const [saved, setSaved] = useState<Activity[]>([]),
    [error, setError] = useState(false),
    [selected, setSelected] = useState(today),
    [draft, setDraft] = useState<Activity | null>(null);
  useEffect(() => {
    const load = () => {
      try {
        setSaved(read(key));
        setError(false);
      } catch {
        setError(true);
      }
    };
    load();
    window.addEventListener("storage", load);
    return () => window.removeEventListener("storage", load);
  }, [key]);
  const reqs = state.requests.filter((r) => r.ownerId === ownerId);
  const requestDates: Activity[] = reqs
    .filter((r) => r.date && r.status !== "cancelled")
    .map((r) => ({
      id: "request:" + r.id,
      title: r.title,
      date: r.date,
      start: "",
      end: "",
      kind: "other",
      requestId: r.id,
      location: r.location,
      reminder: "",
    }));
  const activities = [...saved, ...requestDates].sort((a, b) =>
    (a.date + a.start).localeCompare(b.date + b.start),
  );
  const labels: Record<Kind, string> = {
    visit: t("Visita técnica", "Site visit"),
    meeting: t("Reunión", "Meeting"),
    work: t("Inicio / avance de obra", "Start / progress"),
    delivery: t("Entrega / cierre", "Delivery / closeout"),
    other: t("Otro", "Other"),
  };
  const date = dateOf(selected),
    first = new Date(date.getFullYear(), date.getMonth(), 1),
    gridStart = monday(first),
    week = monday(dateOf(today));
  const weekly = activities.filter(
    (a) => a.date >= dayKey(week) && a.date < dayKey(shift(week, 7)),
  );
  const dayItems = activities.filter((a) => a.date === selected),
    upcoming = activities.filter((a) => a.date >= today).slice(0, 4);
  function changeDay(d: Date) {
    setSelected(dayKey(d));
    setDraft(null);
  }
  function save(a: Activity, remove = false) {
    try {
      const next = read(key).filter((old) => old.id !== a.id);
      if (!remove) next.push(a);
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      setDraft(null);
      setSelected(a.date);
      setError(false);
    } catch {
      setError(true);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft && draft.title.trim() && draft.end > draft.start)
      save({ ...draft, title: draft.title.trim() });
  }
  const format = (d: Date, options: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString(language, options);
  return (
    <section className="owner-agenda">
      <header className="oa-head">
        <div>
          <h2>
            <PiCalendarBlank />
            {t("Mi agenda", "My schedule")}
          </h2>
          <p>
            {t(
              "Organiza las visitas y actividades de tus proyectos.",
              "Organize project visits and activities.",
            )}
          </p>
        </div>
        <div className="oa-metrics">
          {(
            [
              [PiCalendarBlank, t("Esta semana", "This week"), weekly.length],
              [
                PiClock,
                t("Visitas técnicas", "Site visits"),
                weekly.filter((a) => a.kind === "visit").length,
              ],
              [
                PiHardHat,
                t("Obra", "Construction"),
                weekly.filter((a) => a.kind === "work").length,
              ],
              [
                PiFlag,
                t("Entregas", "Deliveries"),
                weekly.filter((a) => a.kind === "delivery").length,
              ],
            ] as const
          ).map(([Icon, label, n]) => (
            <div key={label}>
              <Icon />
              <span>
                <b>{n}</b>
                {label}
              </span>
            </div>
          ))}
        </div>
      </header>
      {error && (
        <p role="alert">
          {t(
            "No se pudo leer o guardar la agenda en este navegador.",
            "Could not read or save the schedule in this browser.",
          )}
        </p>
      )}
      <div className="oa-layout">
        <section className="oa-calendar">
          <header>
            <button
              aria-label={t("Mes anterior", "Previous month")}
              onClick={() =>
                changeDay(new Date(date.getFullYear(), date.getMonth() - 1, 1))
              }
            >
              <PiCaretLeft />
            </button>
            <h3>{format(date, { month: "long", year: "numeric" })}</h3>
            <button
              aria-label={t("Mes siguiente", "Next month")}
              onClick={() =>
                changeDay(new Date(date.getFullYear(), date.getMonth() + 1, 1))
              }
            >
              <PiCaretRight />
            </button>
          </header>
          <div className="oa-grid">
            {Array.from({ length: 7 }, (_, i) => (
              <strong key={i}>
                {format(shift(gridStart, i), { weekday: "short" })}
              </strong>
            ))}
            {Array.from(
              {
                length:
                  Math.ceil(
                    (((first.getDay() + 6) % 7) +
                      new Date(
                        date.getFullYear(),
                        date.getMonth() + 1,
                        0,
                      ).getDate()) /
                      7,
                  ) * 7,
              },
              (_, i) => {
                const d = shift(gridStart, i),
                  v = dayKey(d),
                  types = new Set(
                    activities.filter((a) => a.date === v).map((a) => a.kind),
                  );
                return (
                  <button
                    key={v}
                    aria-label={format(d, { dateStyle: "full" })}
                    aria-pressed={v === selected}
                    data-muted={d.getMonth() !== date.getMonth()}
                    onClick={() => changeDay(d)}
                  >
                    {d.getDate()}
                    <span>
                      {[...types].map((k) => (
                        <i className={"oa-dot " + k} key={k} />
                      ))}
                    </span>
                  </button>
                );
              },
            )}
          </div>
          <div className="oa-legend">
            {kinds.map((k) => (
              <span key={k}>
                <i className={"oa-dot " + k} />
                {labels[k]}
              </span>
            ))}
          </div>
          <button className="oa-link" onClick={() => changeDay(dateOf(today))}>
            {t("Volver a hoy", "Back to today")}
          </button>
        </section>
        <section className="oa-day">
          <header>
            <h3>
              {format(date, { weekday: "long", day: "numeric", month: "long" })}
            </h3>
          </header>
          {dayItems.map((a) => {
            const source = a.id.startsWith("request:"),
              r = reqs.find((r) => r.id === a.requestId);
            return (
              <article key={a.id} className={"oa-event " + a.kind}>
                <strong>
                  {a.start || t("Sin hora", "No time")}
                  {a.end && <small>{a.end}</small>}
                </strong>
                <div>
                  <b>{a.title}</b>
                  <small>
                    {source
                      ? t(
                          "Fecha deseada de la solicitud",
                          "Requested service date",
                        )
                      : labels[a.kind]}
                  </small>
                  {r && !source && <small>{r.title}</small>}
                  {a.location && (
                    <small>
                      <PiMapPin />
                      {a.location}
                    </small>
                  )}
                </div>
                {source ? (
                  <a
                    className="oa-link"
                    href={"#/workspace/owner/requests/" + a.requestId}
                  >
                    {t("Ver solicitud", "View request")}
                  </a>
                ) : (
                  <div className="oa-actions">
                    <button
                      title={t("Editar actividad", "Edit activity")}
                      aria-label={t("Editar actividad", "Edit activity")}
                      onClick={() => setDraft({ ...a })}
                    >
                      <PiPencilSimple />
                    </button>
                    <button
                      title={t("Exportar al calendario", "Export to calendar")}
                      aria-label={t(
                        "Exportar al calendario",
                        "Export to calendar",
                      )}
                      onClick={() => exportEvent(a)}
                    >
                      <PiCalendarPlus />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
          {!dayItems.length && (
            <p className="oa-empty">
              {t(
                "Sin actividades para este día.",
                "No activities scheduled for this day.",
              )}
            </p>
          )}
          {draft ? (
            <form onSubmit={submit}>
              <label>
                {t("Actividad", "Activity")}
                <input
                  autoFocus
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                />
              </label>
              <label>
                {t("Tipo", "Type")}
                <select
                  value={draft.kind}
                  onChange={(e) =>
                    setDraft({ ...draft, kind: e.target.value as Kind })
                  }
                >
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {labels[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Fecha", "Date")}
                <input
                  type="date"
                  required
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                />
              </label>
              {(["start", "end"] as const).map((k) => (
                <label key={k}>
                  {k === "start" ? t("Inicio", "Start") : t("Fin", "End")}
                  <input
                    type="time"
                    required
                    value={draft[k]}
                    onChange={(e) =>
                      setDraft({ ...draft, [k]: e.target.value })
                    }
                  />
                </label>
              ))}
              <label>
                {t("Solicitud vinculada", "Linked request")}
                <select
                  value={draft.requestId}
                  onChange={(e) =>
                    setDraft({ ...draft, requestId: e.target.value })
                  }
                >
                  <option value="">{t("Ninguna", "None")}</option>
                  {reqs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Lugar o enlace", "Location or link")}
                <input
                  value={draft.location}
                  onChange={(e) =>
                    setDraft({ ...draft, location: e.target.value })
                  }
                />
              </label>
              <label>
                {t("Aviso al exportar", "Calendar export reminder")}
                <select
                  value={draft.reminder}
                  onChange={(e) =>
                    setDraft({ ...draft, reminder: e.target.value })
                  }
                >
                  <option value="">{t("Sin aviso", "None")}</option>
                  {[15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} min
                    </option>
                  ))}
                </select>
              </label>
              {draft.end <= draft.start && (
                <p role="alert">
                  {t(
                    "El fin debe ser posterior al inicio.",
                    "End time must be after start.",
                  )}
                </p>
              )}
              <div className="oa-form-actions">
                <button
                  className="oa-primary"
                  disabled={!draft.title.trim() || draft.end <= draft.start}
                >
                  {t("Guardar", "Save")}
                </button>
                <button type="button" onClick={() => setDraft(null)}>
                  {t("Descartar cambios", "Discard changes")}
                </button>
                {saved.some((a) => a.id === draft.id) && (
                  <button type="button" onClick={() => save(draft, true)}>
                    {t("Cancelar actividad", "Cancel activity")}
                  </button>
                )}
              </div>
            </form>
          ) : (
            <button
              className="oa-add"
              onClick={() => setDraft(blank(selected))}
            >
              <PiPlus />
              {t("Agregar actividad", "Add activity")}
            </button>
          )}
        </section>
      </div>
      <section className="oa-next">
        <h3>{t("Próximas actividades", "Upcoming activities")}</h3>
        {upcoming.length ? (
          upcoming.map((a) => (
            <button key={a.id} onClick={() => changeDay(dateOf(a.date))}>
              <i className={"oa-dot " + a.kind} />
              <strong>
                {format(dateOf(a.date), { day: "numeric", month: "short" })}
              </strong>
              {a.title} {a.start}
              <PiCaretRight />
            </button>
          ))
        ) : (
          <p>
            {t(
              "Aún no hay actividades próximas.",
              "No upcoming activities yet.",
            )}
          </p>
        )}
      </section>
    </section>
  );
}
