import { useState, type FormEvent } from "react";
import {
  PiChatCircleText,
  PiClock,
  PiGear,
  PiPlus,
  PiTicket,
} from "react-icons/pi";
import {
  priorities,
  supportAreas,
  supportTypes,
  ticketStates,
  ticketSla,
  type SupportPolicy,
  type SupportTicket,
} from "@/domain/support";
import { AdminPanel, AdminTable } from "../operations/admin-components";

export type Customer = {
  id: string;
  name: string;
  role: "owner" | "contractor";
};
export type Save = (path: string, body: unknown) => Promise<{ id?: string }>;
const authors = {
  agent: "Agente de soporte",
  customer: "Solicitante",
  automatic: "Sistema",
};
export const slaLabels = {
  pending: "Dentro del plazo",
  late: "Fuera del SLA",
  met: "SLA cumplido",
  unknown: "Sin medición histórica",
};
export const formatStamp = (value: string | number) =>
  new Date(value).toLocaleString("es-US", {
    dateStyle: "short",
    timeStyle: "short",
  });
export const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

function Classification({ ticket }: { ticket?: SupportTicket }) {
  return (
    <>
      <label>
        Tipo
        <select name="type" defaultValue={ticket?.type ?? "question"}>
          {options(supportTypes)}
        </select>
      </label>
      <label>
        Módulo / Área
        <select name="area" defaultValue={ticket?.area ?? "general"}>
          {options(supportAreas)}
        </select>
      </label>
      <label>
        Prioridad
        <select name="priority" defaultValue={ticket?.priority ?? "medium"}>
          {options(priorities)}
        </select>
      </label>
    </>
  );
}

export function NewTicket({
  customers,
  save,
  busy,
  close,
}: {
  customers: Customer[];
  save: Save;
  busy: boolean;
  close: (id?: string) => void;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await save(
      "/api/support/create",
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (result.id) close(result.id);
  }
  return (
    <AdminPanel
      title="Registrar ticket"
      icon={<PiPlus />}
      action={
        <button className="adm-button" onClick={() => close()}>
          Cancelar
        </button>
      }
    >
      <form className="support-form" onSubmit={submit}>
        <label>
          Solicitante
          <select name="userId" required defaultValue="">
            <option value="" disabled>
              Selecciona una cuenta
            </option>
            {customers.map(({ id, name, role }) => (
              <option value={id} key={id}>
                {name} · {role === "owner" ? "Propietario" : "Contratista"}
              </option>
            ))}
          </select>
        </label>
        <Classification />
        <label className="support-wide">
          Asunto
          <input name="subject" required maxLength={150} />
        </label>
        <label className="support-wide">
          Solicitud original
          <textarea name="message" required maxLength={3000} rows={3} />
        </label>
        <button
          className="adm-button primary"
          disabled={busy || !customers.length}
        >
          Crear ticket
        </button>
      </form>
    </AdminPanel>
  );
}

export function TicketDetail({
  ticket,
  now,
  write,
  busy,
  save,
  close,
}: {
  ticket: SupportTicket;
  now: number;
  write: boolean;
  busy: boolean;
  save: Save;
  close: () => void;
}) {
  const [tab, setTab] = useState("Gestión");
  const sla = ticketSla(ticket, now);
  const conversation =
    ticket.history ??
    (ticket.response
      ? [
          {
            author: "agent" as const,
            text: ticket.response,
            at: ticket.updatedAt ?? ticket.createdAt,
          },
        ]
      : []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const result = await save("/api/support/triage", {
      ...Object.fromEntries(data),
      id: ticket.id,
      escalated: data.has("escalated"),
    });
    if (result.id) {
      (form.elements.namedItem("reply") as HTMLTextAreaElement).value = "";
      (form.elements.namedItem("note") as HTMLTextAreaElement).value = "";
    }
  }
  return (
    <AdminPanel
      title={"Detalle · " + ticket.number}
      icon={<PiTicket />}
      action={
        <button className="adm-button" onClick={close}>
          Cerrar
        </button>
      }
    >
      <div className="support-detail-title">
        <strong>{ticket.subject}</strong>
        <span>
          {ticket.customer} · {formatStamp(sla.start)}
          {ticket.sample ? " · Muestra ficticia" : ""}
        </span>
      </div>
      <div className="support-tabs" aria-label="Detalle del ticket">
        {["Gestión", "Conversación", "Bitácora"].map((label) => (
          <button
            key={label}
            aria-pressed={tab === label}
            onClick={() => setTab(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "Gestión" && (
        <>
          <div className={"support-sla-note " + sla.state}>
            <PiClock /> <strong>{slaLabels[sla.state]}</strong>
            <span>Responder antes de {formatStamp(sla.responseDue)}</span>
            <span>Resolver antes de {formatStamp(sla.resolutionDue)}</span>
          </div>
          <form className="support-form" onSubmit={submit}>
            <fieldset disabled={!write || busy}>
              <Classification ticket={ticket} />
              <label>
                Estado
                <select name="status" defaultValue={ticket.status}>
                  {options(ticketStates)}
                </select>
              </label>
              <label>
                Asignación
                <select
                  name="assignment"
                  defaultValue={ticket.queue ?? "unassigned"}
                >
                  <option value="unassigned">Sin asignar</option>
                  <option value="automatic">Automática según el área</option>
                  {options(supportAreas)}
                </select>
              </label>
              <label className="support-check">
                <input
                  type="checkbox"
                  name="escalated"
                  defaultChecked={ticket.escalated}
                />{" "}
                Escalar para seguimiento
              </label>
              {write && (
                <>
                  <label className="support-wide">
                    Respuesta al solicitante
                    <textarea
                      name="reply"
                      rows={3}
                      maxLength={2000}
                      placeholder="Se envía al chat del ticket"
                    />
                  </label>
                  <label className="support-wide">
                    Nota interna
                    <textarea
                      name="note"
                      rows={2}
                      maxLength={2000}
                      placeholder="Visible para el equipo de soporte"
                    />
                  </label>
                  <button className="adm-button primary">
                    Guardar gestión
                  </button>
                </>
              )}
            </fieldset>
          </form>
        </>
      )}
      {tab === "Conversación" && (
        <div className="support-conversation">
          <article>
            <strong>
              <PiChatCircleText /> Solicitud original
            </strong>
            <p>{ticket.message}</p>
          </article>
          {conversation.map((entry, index) => (
            <article key={index} className={entry.author}>
              <strong>
                {authors[entry.author]} · {formatStamp(entry.at)}
              </strong>
              <p>{entry.text}</p>
            </article>
          ))}
        </div>
      )}
      {tab === "Bitácora" && (
        <AdminTable
          headings={["Fecha", "Responsable", "Actividad"]}
          rows={[...(ticket.log ?? [])]
            .reverse()
            .map((event) => [formatStamp(event.at), event.actor, event.text])}
          empty="Este ticket todavía no tiene movimientos registrados."
        />
      )}
    </AdminPanel>
  );
}

export function SlaSettings({
  policy,
  write,
  busy,
  save,
}: {
  policy: SupportPolicy;
  write: boolean;
  busy: boolean;
  save: Save;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const targets = Object.keys(priorities).map((key) => [
      key,
      {
        response: Number(data.get(key + "-response")),
        resolution: Number(data.get(key + "-resolution")),
      },
    ]);
    await save("/api/support/policy", {
      automatic: data.has("automatic"),
      targets: Object.fromEntries(targets),
    });
  }
  return (
    <AdminPanel title="Política de SLA y asignación" icon={<PiGear />}>
      <p>
        Los plazos se cuentan en horas corridas desde la apertura. Los cambios
        se aplican a tickets nuevos y al reclasificar una prioridad.
      </p>
      <form className="support-form" onSubmit={submit}>
        <fieldset disabled={!write || busy}>
          <label className="support-check support-wide">
            <input
              type="checkbox"
              name="automatic"
              defaultChecked={policy.automatic}
            />{" "}
            Asignar tickets nuevos automáticamente según su área
          </label>
          {(
            Object.entries(priorities) as [keyof typeof priorities, string][]
          ).map(([key, label]) => (
            <div className="support-target support-wide" key={key}>
              <strong>Prioridad {label.toLowerCase()}</strong>
              <label>
                Primera respuesta (h)
                <input
                  type="number"
                  name={key + "-response"}
                  min={1}
                  max={720}
                  required
                  defaultValue={policy.targets[key].response}
                />
              </label>
              <label>
                Resolución (h)
                <input
                  type="number"
                  name={key + "-resolution"}
                  min={1}
                  max={720}
                  required
                  defaultValue={policy.targets[key].resolution}
                />
              </label>
            </div>
          ))}
          {write && (
            <button className="adm-button primary">Guardar política</button>
          )}
        </fieldset>
      </form>
    </AdminPanel>
  );
}
