import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiBell,
  PiCalendarBlank,
  PiCaretLeft,
  PiCaretRight,
  PiCheckCircle,
  PiDownload,
  PiFileText,
  PiHardHat,
  PiMapPin,
  PiPlus,
  PiStack,
  PiUsers,
} from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import { useAuth } from "@/auth/auth-provider";
import { defaultContractorPreferences, panelClock } from "@/domain/contractor-settings";
import { categories } from "@/data/catalog";
import {
  agendaKinds,
  type ContractorActivity,
  type LeadRecord,
} from "@/domain/contractor-leads";
import { useStore } from "@/domain/store";
import { projectProgress } from "@/domain/project-tracking";
import type { Language } from "@/domain/types";
import { downloadDocument } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import { contractorPipeline } from "./contractor-pipeline";
import { useContractorLeads } from "./use-contractor-leads";
import "./contractor-agenda.css";

const base = "#/workspace/contractor";
type Activity = ContractorActivity & { source: "lead" | "agenda" | "request" };
type View = "day" | "week" | "month";
const dateKey = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
const asDate = (value: string) => new Date(value + "T12:00:00");
function offset(date: Date, days: number) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    12,
  );
}
function weekStart(date: Date) {
  return offset(date, -((date.getDay() + 6) % 7));
}

function AgendaCard({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="cag-panel">
      <header>
        <h2>
          <PiCalendarBlank aria-hidden="true" />
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function exportActivity(activity: Activity) {
  const escape = (s: string) =>
    s
      .replaceAll("\\", "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/[,;]/g, "\\$&");
  const stamp = (time: string) =>
    activity.date.replaceAll("-", "") + "T" + time.replace(":", "") + "00";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Home Connect//Contractor Schedule//EN",
    "BEGIN:VEVENT",
    "UID:" + activity.id + "@homeconnect",
    "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""),
    "DTSTART:" + stamp(activity.time),
    ...(activity.end ? ["DTEND:" + stamp(activity.end)] : []),
    "SUMMARY:" + escape(activity.title),
    "LOCATION:" + escape(activity.location),
    "DESCRIPTION:" + escape(activity.notes ?? ""),
    ...(activity.reminder
      ? [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          "DESCRIPTION:" + escape(activity.title),
          "TRIGGER:-PT" + activity.reminder + "M",
          "END:VALARM",
        ]
      : []),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  downloadDocument(
    new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }),
    "home-connect-" + activity.id + ".ics",
  );
}

export function ContractorAgenda({
  language,
  initialDate,
  initialActivity,
}: {
  language: Language;
  initialDate?: string;
  initialActivity?: string;
}) {
  const { state, professionalId } = useStore(),
    t = copy(language);
  const { data, setData, endpoint, error, refresh } =
    useContractorLeads(professionalId);
  const { related, projects } = contractorPipeline(state, professionalId);
  const { user } = useAuth();
  const preferences = user?.contractorPreferences ?? defaultContractorPreferences;
  const [instant, setInstant] = useState(() => new Date());
  const now = panelClock(instant, preferences.timeZone);
  const today = dateKey(now);
  const [selected, setSelected] = useState(
      initialDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(initialDate) &&
        Number.isFinite(asDate(initialDate).valueOf())
        ? initialDate
        : today,
    ),
    [picked, setPicked] = useState(initialActivity ?? ""),
    [view, setView] = useState<View>("month");
  const [draft, setDraft] = useState<Activity>(),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState<{ error: boolean; text: string }>();
  useEffect(() => {
    const timer = window.setInterval(() => setInstant(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const types = {
    visit: t("Visita técnica", "Site visit"),
    meeting: t("Reunión", "Meeting"),
    delivery: t("Entrega / cotización", "Delivery / estimate"),
    work: t("Inicio / avance de obra", "Work start / progress"),
    other: t("Otra actividad", "Other activity"),
  };
  const statusLabels = {
    scheduled: t("Programada", "Scheduled"),
    completed: t("Realizada", "Completed"),
    cancelled: t("Cancelada", "Cancelled"),
  };
  const requestMap = new Map(related.map((request) => [request.id, request]));
  const activities: Activity[] = [
    ...(data?.activities ?? []).map((activity) => ({
      ...activity,
      source: "agenda" as const,
    })),
    ...(data?.records ?? []).flatMap(({ requestId, visit }) => {
      const request = requestMap.get(requestId);
      return visit && request && request.status !== "cancelled"
        ? [
            {
              ...visit,
              id: "visit-" + requestId,
              requestId,
              kind: "visit" as const,
              title: request.title,
              source: "lead" as const,
            },
          ]
        : [];
    }),
    ...related
      .filter(
        (request) =>
          /^\d{4}-\d{2}-\d{2}$/.test(request.date) &&
          request.status !== "cancelled",
      )
      .map((request) => ({
        id: "requested-" + request.id,
        requestId: request.id,
        title: request.title,
        date: request.date,
        time: "",
        location: request.location,
        kind: "other" as const,
        source: "request" as const,
      })),
  ].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const scheduled = activities.filter(
    (activity) =>
      activity.source !== "request" &&
      (activity.status ?? "scheduled") === "scheduled",
  );
  const conflicts = new Set<string>();
  for (const [index, first] of scheduled.entries()) {
    for (const second of scheduled.slice(index + 1)) {
      if (first.date !== second.date || second.time > (first.end || first.time))
        break;
      if (
        first.time === second.time ||
        (first.end && second.time < first.end)
      ) {
        conflicts.add(first.id);
        conflicts.add(second.id);
      }
    }
  }
  const due = preferences.inApp && preferences.reminders && preferences.notices.visits ? scheduled.filter((activity) => {
    const minutes =
      (new Date(activity.date + "T" + activity.time).getTime() -
        now.getTime()) /
      60_000;
    return (
      Boolean(activity.reminder) &&
      minutes >= 0 &&
      minutes <= activity.reminder!
    );
  }) : [];
  const upcoming = scheduled
    .filter((activity) => new Date(activity.date + "T" + activity.time) >= now)
    .slice(0, 6);
  const week = dateKey(weekStart(now)),
    nextWeek = dateKey(offset(weekStart(now), 7));
  const currentWeek = activities.filter(
    (a) =>
      a.source !== "request" &&
      a.status !== "cancelled" &&
      a.date >= week &&
      a.date < nextWeek,
  );
  const metrics = [
    [
      PiCalendarBlank,
      t("Actividades de la semana", "Weekly activities"),
      currentWeek.length,
    ],
    [
      PiMapPin,
      types.visit,
      currentWeek.filter((a) => a.kind === "visit").length,
    ],
    [
      PiUsers,
      types.meeting,
      currentWeek.filter((a) => a.kind === "meeting").length,
    ],
    [
      PiFileText,
      types.delivery,
      currentWeek.filter((a) => a.kind === "delivery").length,
    ],
    [
      PiHardHat,
      types.work,
      currentWeek.filter((a) => a.kind === "work").length,
    ],
    [
      PiCheckCircle,
      t("Actividades con conflicto", "Conflicting activities"),
      conflicts.size,
    ],
  ] as const;
  const focus = asDate(selected),
    first = new Date(focus.getFullYear(), focus.getMonth(), 1, 12);
  const calendarStart = view === "month" ? weekStart(first) : weekStart(focus);
  const calendarDays =
    view === "month"
      ? Math.ceil(
          (((first.getDay() + 6) % 7) +
            new Date(focus.getFullYear(), focus.getMonth() + 1, 0).getDate()) /
            7,
        ) * 7
      : 7;
  const list =
    view === "week"
      ? activities.filter(
          (a) =>
            a.date >= dateKey(calendarStart) &&
            a.date < dateKey(offset(calendarStart, 7)),
        )
      : activities.filter((a) => a.date === selected);
  const active =
    list.find((a) => a.id === picked) ??
    list.find((a) => a.date === selected) ??
    list[0];
  const request = active && requestMap.get(active.requestId);
  const display = (date: string, opts: Intl.DateTimeFormatOptions) =>
    asDate(date).toLocaleDateString(language, opts);
  const short = (date: string) =>
    display(date, { day: "numeric", month: "short" });
  const label = (activity: Activity) =>
    activity.source === "request"
      ? t("Fecha solicitada", "Requested date")
      : statusLabels[activity.status ?? "scheduled"];
  const kind = (activity: Activity) =>
    activity.source === "request"
      ? t("Fecha solicitada", "Requested date")
      : types[activity.kind];

  function go(date: string, id = "") {
    setSelected(date);
    setPicked(id);
    setDraft(undefined);
  }
  function move(direction: number) {
    if (view === "month")
      go(
        dateKey(
          new Date(focus.getFullYear(), focus.getMonth() + direction, 1, 12),
        ),
      );
    else go(dateKey(offset(focus, direction * (view === "week" ? 7 : 1))));
  }
  async function persist(
    body: Record<string, unknown>,
    date: string,
    activityId: string,
  ) {
    if (busy || !data) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await apiRequest<{
        activity?: ContractorActivity;
        record?: LeadRecord;
      }>(endpoint, body);
      setData((previous) => {
        if (!previous) return previous;
        const { activity, record } = result;
        return {
          ...previous,
          activities: activity
            ? [
                ...(previous.activities ?? []).filter(
                  (a) => a.id !== activity.id,
                ),
                activity,
              ]
            : previous.activities,
          records: record
            ? [
                ...previous.records.filter(
                  (r) => r.requestId !== record.requestId,
                ),
                record,
              ]
            : previous.records,
        };
      });
      go(date, activityId);
      setNotice({
        error: false,
        text: t("Agenda actualizada.", "Schedule updated."),
      });
    } catch (cause) {
      setNotice({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const fields = new FormData(event.currentTarget);
    const date = String(fields.get("date")),
      time = String(fields.get("time")),
      end = String(fields.get("end") || "");
    if (end && end <= time) {
      setNotice({
        error: true,
        text: t(
          "La hora de fin debe ser posterior al inicio.",
          "End time must be after start.",
        ),
      });
      return;
    }
    const schedule = {
      date,
      time,
      end,
      location: fields.get("location"),
      notes: fields.get("notes"),
      reminder: Number(fields.get("reminder")),
    };
    const body =
      draft.source === "lead"
        ? { action: "visit", requestId: draft.requestId, ...schedule }
        : {
            action: "activity",
            id: draft.id,
            requestId: draft.contactId
              ? draft.requestId
              : fields.get("requestId"),
            contactId: draft.contactId,
            title: fields.get("title"),
            kind: fields.get("kind"),
            ...schedule,
          };
    void persist(body, date, draft.id);
  }
  function setStatus(
    activity: Activity,
    status: "completed" | "cancelled" | "scheduled",
  ) {
    const body =
      activity.source === "lead"
        ? { action: "visit-status", requestId: activity.requestId, status }
        : { action: "activity-status", id: activity.id, status };
    void persist(body, activity.date, activity.id);
  }
  return (
    <section className="contractor-agenda">
      <header className="cag-title">
        <h1>
          <PiCalendarBlank />
          {t("Agenda · Gestión de actividades", "Schedule · Activities")}
        </h1>
        <button
          disabled={!data || busy}
          onClick={() => {
            setNotice(undefined);
            setDraft({
              source: "agenda",
              id: crypto.randomUUID(),
              requestId: "",
              title: "",
              date: selected,
              time: "09:00",
              end: "",
              location: "",
              kind: "visit",
            });
          }}
        >
          <PiPlus />
          {t("Nueva actividad", "New activity")}
        </button>
      </header>
      <p>
        {t(
          "Organiza las visitas, reuniones, entregas y actividades de tus proyectos.",
          "Organize visits, meetings, deliveries and activities for your projects.",
        )}
      </p>
      <div className="cag-metrics">
        {metrics.map(([Icon, name, value]) => (
          <div key={name}>
            <Icon aria-hidden="true" />
            <span>
              <b>{data ? value : "—"}</b>
              {name}
            </span>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={refresh}>{t("Reintentar", "Retry")}</button>
        </p>
      )}
      {!data && !error && (
        <p role="status">{t("Cargando agenda…", "Loading schedule…")}</p>
      )}
      {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      {due.length > 0 && (
        <div className="cag-reminder" role="status">
          <PiBell />
          {t("Recordatorio", "Reminder")}
          {due.map((a) => (
            <button key={a.id} disabled={busy} onClick={() => go(a.date, a.id)}>
              {a.time} · {a.title}
            </button>
          ))}
        </div>
      )}
      <div className="cag-grid">
        <AgendaCard title={t("Calendario", "Calendar")}>
          <div className="cag-calendar">
            <div
              className="cag-views"
              role="group"
              aria-label={t("Vista de la agenda", "Schedule view")}
            >
              {(
                [
                  ["day", t("Día", "Day")],
                  ["week", t("Semana", "Week")],
                  ["month", t("Mes", "Month")],
                ] as const
              ).map(([key, title]) => (
                <button
                  key={key}
                  disabled={busy}
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                >
                  {title}
                </button>
              ))}
            </div>
            <div className="cag-nav">
              <button
                disabled={busy}
                aria-label={t("Período anterior", "Previous period")}
                onClick={() => move(-1)}
              >
                <PiCaretLeft />
              </button>
              <strong>
                {view === "day"
                  ? short(selected)
                  : display(selected, { month: "long", year: "numeric" })}
              </strong>
              <button
                disabled={busy}
                aria-label={t("Período siguiente", "Next period")}
                onClick={() => move(1)}
              >
                <PiCaretRight />
              </button>
            </div>
            {view === "day" ? (
              <input
                type="date"
                aria-label={t("Elegir fecha", "Choose date")}
                value={selected}
                disabled={busy}
                onChange={(e) => {
                  if (e.target.value) go(e.target.value);
                }}
              />
            ) : (
              <div className="cag-days">
                {Array.from({ length: 7 }, (_, i) => (
                  <strong key={i}>
                    {offset(calendarStart, i).toLocaleDateString(language, {
                      weekday: "short",
                    })}
                  </strong>
                ))}
                {Array.from({ length: calendarDays }, (_, i) => {
                  const date = offset(calendarStart, i),
                    key = dateKey(date);
                  const dots = [
                    ...new Set(
                      activities
                        .filter(
                          (a) => a.date === key && a.status !== "cancelled",
                        )
                        .map((a) => a.kind),
                    ),
                  ];
                  return (
                    <button
                      key={key}
                      disabled={busy}
                      data-muted={date.getMonth() !== focus.getMonth()}
                      aria-label={display(key, { dateStyle: "full" })}
                      aria-current={key === today ? "date" : undefined}
                      aria-pressed={selected === key}
                      onClick={() => go(key)}
                    >
                      {date.getDate()}
                      <span aria-hidden="true">
                        {dots.map((k) => (
                          <i key={k} data-kind={k} />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <button
              className="cag-today"
              disabled={busy}
              onClick={() => go(today)}
            >
              {t("Volver a hoy", "Back to today")}
            </button>
            <div className="cag-legend">
              {agendaKinds.map((k) => (
                <span key={k}>
                  <i data-kind={k} />
                  {types[k]}
                </span>
              ))}
            </div>
          </div>
        </AgendaCard>
        <AgendaCard
          title={
            view === "week"
              ? t("Agenda de la semana", "Weekly schedule")
              : t("Agenda del día", "Daily schedule")
          }
          action={
            <time dateTime={selected}>
              {view === "week"
                ? short(dateKey(calendarStart)) +
                  " – " +
                  short(dateKey(offset(calendarStart, 6)))
                : short(selected)}
            </time>
          }
        >
          <ul className="cag-list">
            {list.map((activity) => (
              <li key={activity.id}>
                <button
                  disabled={busy}
                  aria-pressed={active?.id === activity.id}
                  onClick={() => go(activity.date, activity.id)}
                >
                  <i data-kind={activity.kind} />
                  <span className="cag-time">
                    {view === "week" && short(activity.date)}
                    {activity.time && <strong>{activity.time}</strong>}
                  </span>
                  <span>
                    <strong>{activity.title}</strong>
                    <small>
                      {kind(activity)}
                      {activity.location && " · " + activity.location}
                    </small>
                  </span>
                  <small className="cag-badge" data-status={activity.status}>
                    {label(activity)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          {!list.length && (
            <p className="cag-empty">
              {t(
                "Sin actividades para este período.",
                "No activities in this period.",
              )}
            </p>
          )}
        </AgendaCard>
        <AgendaCard
          title={
            draft
              ? t("Editar agenda", "Edit schedule")
              : t("Detalle de la actividad", "Activity details")
          }
        >
          {draft ? (
            <form className="cag-form" key={draft.id} onSubmit={save}>
              {draft.source === "agenda" && (
                <>
                  <label>
                    {t("Actividad", "Activity")}
                    <input
                      name="title"
                      required
                      minLength={2}
                      maxLength={140}
                      defaultValue={draft.title}
                      autoFocus
                    />
                  </label>
                  <label>
                    {t("Tipo", "Type")}
                    <select name="kind" defaultValue={draft.kind}>
                      {agendaKinds.map((k) => (
                        <option key={k} value={k}>
                          {types[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Proyecto o solicitud", "Project or request")}
                    <select
                      name="requestId"
                      defaultValue={draft.requestId}
                      disabled={Boolean(draft.contactId)}
                    >
                      <option value="">{t("Sin vínculo", "Unlinked")}</option>
                      {related.map((r) => (
                        <option key={r.id} value={r.id}>
                          {jobsTitle(r.id, r.title)}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                {t("Fecha", "Date")}
                <input
                  name="date"
                  type="date"
                  defaultValue={draft.date}
                  required
                />
              </label>
              <div className="cag-hours">
                <label>
                  {t("Inicio", "Start")}
                  <input
                    name="time"
                    type="time"
                    defaultValue={draft.time}
                    required
                  />
                </label>
                <label>
                  {t("Fin (opcional)", "End (optional)")}
                  <input name="end" type="time" defaultValue={draft.end} />
                </label>
              </div>
              <label>
                {t("Lugar", "Location")}
                <input
                  name="location"
                  maxLength={180}
                  defaultValue={draft.location}
                />
              </label>
              <label>
                {t("Notas", "Notes")}
                <textarea
                  name="notes"
                  maxLength={1500}
                  defaultValue={draft.notes}
                />
              </label>
              <label>
                {t("Recordatorio", "Reminder")}
                <select name="reminder" defaultValue={draft.reminder ?? 0}>
                  <option value="0">{t("Sin aviso", "No reminder")}</option>
                  {[15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} min {t("antes", "before")}
                    </option>
                  ))}
                </select>
              </label>
              <div className="cag-actions">
                <button className="cag-primary" disabled={busy}>
                  {t("Guardar actividad", "Save activity")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDraft(undefined)}
                >
                  {t("Descartar", "Discard")}
                </button>
              </div>
            </form>
          ) : active ? (
            <div className="cag-detail">
              <h3>{active.title}</h3>
              <p className="cag-badge" data-status={active.status}>
                {label(active)}
              </p>
              <dl>
                {request && (
                  <div>
                    <dt>{t("Proyecto", "Project")}</dt>
                    <dd>
                      <a
                        href={
                          base + "/requests/" + encodeURIComponent(request.id)
                        }
                      >
                        {jobsTitle(request.id, request.title)}
                      </a>
                    </dd>
                  </div>
                )}
                {(data?.contacts.find(
                  (contact) => contact.id === active.contactId,
                )?.name ||
                  data?.owners[active.requestId]) && (
                  <div>
                    <dt>{t("Cliente", "Client")}</dt>
                    <dd>
                      {data?.contacts.find(
                        (contact) => contact.id === active.contactId,
                      )?.name || data?.owners[active.requestId]}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{t("Fecha", "Date")}</dt>
                  <dd>{display(active.date, { dateStyle: "long" })}</dd>
                </div>
                <div>
                  <dt>{t("Hora", "Time")}</dt>
                  <dd>
                    {active.time || "—"}
                    {active.end && " – " + active.end}
                  </dd>
                </div>
                <div>
                  <dt>{t("Tipo", "Type")}</dt>
                  <dd>{kind(active)}</dd>
                </div>
                {active.location && (
                  <div>
                    <dt>{t("Lugar", "Location")}</dt>
                    <dd>{active.location}</dd>
                  </div>
                )}
                {active.reminder ? (
                  <div>
                    <dt>{t("Recordatorio", "Reminder")}</dt>
                    <dd>{active.reminder} min</dd>
                  </div>
                ) : null}
              </dl>
              {active.notes && <p className="cag-note">{active.notes}</p>}
              {conflicts.has(active.id) && (
                <p className="cag-conflict">
                  {t(
                    "Esta actividad coincide con otra de tu agenda.",
                    "This activity overlaps another scheduled activity.",
                  )}
                </p>
              )}
              {active.source !== "request" && (
                <div className="cag-actions">
                  <button
                    disabled={
                      busy || (active.status ?? "scheduled") !== "scheduled"
                    }
                    onClick={() => setDraft(active)}
                  >
                    {t("Editar", "Edit")}
                  </button>
                  {(active.status ?? "scheduled") === "scheduled" ? (
                    <>
                      <button
                        className="cag-primary"
                        disabled={busy}
                        onClick={() => setStatus(active, "completed")}
                      >
                        {t("Marcar realizada", "Mark completed")}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => setStatus(active, "cancelled")}
                      >
                        {t("Cancelar actividad", "Cancel activity")}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => exportActivity(active)}
                      >
                        <PiDownload /> {t("Exportar .ics", "Export .ics")}
                      </button>
                    </>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() => setStatus(active, "scheduled")}
                    >
                      {t("Reactivar", "Reactivate")}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="cag-empty">
              {t(
                "Elige una actividad para ver sus detalles.",
                "Choose an activity to see its details.",
              )}
            </p>
          )}
        </AgendaCard>
      </div>
      <div className="cag-bottom">
        <AgendaCard title={t("Próximas actividades", "Upcoming activities")}>
          <ul className="cag-next">
            {upcoming.map((a) => (
              <li key={a.id}>
                <button disabled={busy} onClick={() => go(a.date, a.id)}>
                  <time dateTime={a.date + "T" + a.time}>
                    {short(a.date)} · {a.time}
                  </time>
                  <i data-kind={a.kind} />
                  <strong>{a.title}</strong>
                  <PiCaretRight />
                </button>
              </li>
            ))}
          </ul>
          {!upcoming.length && (
            <p className="cag-empty">
              {t("Sin actividades próximas.", "No upcoming activities.")}
            </p>
          )}
        </AgendaCard>
        <AgendaCard
          title={t("Mis proyectos con agenda", "Projects with activities")}
        >
          <ul className="cag-next">
            {projects
              .filter((project) =>
                activities.some(
                  (a) =>
                    a.requestId === project.requestId &&
                    a.status !== "cancelled",
                ),
              )
              .map((project) => {
                const photo = categories.find(
                  (c) => c.id === requestMap.get(project.requestId)?.categoryId,
                )?.image;
                const progress = projectProgress(project);
                return (
                  <li key={project.id}>
                    <a
                      href={
                        base + "/projects/" + encodeURIComponent(project.id)
                      }
                    >
                      {photo ? <img src={photo} alt="" /> : <PiStack />}
                      <strong>{project.title}</strong>
                      <progress
                        value={progress}
                        max={100}
                        aria-label={t("Avance", "Progress")}
                      />
                      <span>{progress}%</span>
                      <PiCaretRight />
                    </a>
                  </li>
                );
              })}
          </ul>
          {!projects.some((project) =>
            activities.some(
              (a) =>
                a.requestId === project.requestId && a.status !== "cancelled",
            ),
          ) && (
            <p className="cag-empty">
              {t(
                "Sin proyectos con actividades vinculadas.",
                "No projects with linked activities.",
              )}
            </p>
          )}
        </AgendaCard>
      </div>
    </section>
  );

  function jobsTitle(id: string, fallback: string) {
    return (
      projects.find((project) => project.requestId === id)?.title ?? fallback
    );
  }
}
