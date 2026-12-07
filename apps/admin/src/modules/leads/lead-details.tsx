import { useState, type FormEvent, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  defaultLeadRules,
  distributable,
  leadCandidates,
  type LeadRules,
} from "@/domain/lead-distribution";
import type { Territory } from "@/domain/coverage-network";
import type {
  DemoState,
  QuoteRequest,
  Proposal,
  Professional,
} from "@/domain/types";
import { isUsProfessional } from "@/domain/us-area";
import { useAdminOperations } from "../operations/admin-provider";
import { leadStage, originLabel, stages } from "./lead-metrics";

const stamp = new Intl.DateTimeFormat("es", {
  dateStyle: "medium",
  timeStyle: "short",
});
const formatDate = (value: string) =>
  Number.isFinite(Date.parse(value)) ? stamp.format(new Date(value)) : "—";
const eventLabels = {
  assigned: "Asignación manual",
  automatic: "Asignación automática",
  released: "Vuelta a distribución general",
  following: "En gestión",
  qualified: "Calificado",
  unqualified: "No calificado",
};

function LeadDialog({
  title,
  description,
  close,
  children,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="lead-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function LeadDetails({
  row,
  proposals,
  state,
  territory,
  rules,
  canEdit,
  client,
  professionalName,
  close,
  saved,
}: {
  row: QuoteRequest;
  proposals: Proposal[];
  state: DemoState;
  territory: Territory;
  rules: LeadRules;
  canEdit: boolean;
  client: string;
  professionalName: (id?: string) => string;
  close: () => void;
  saved: (message: string) => void;
}) {
  const { mutate } = useAdminOperations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready =
    distributable(row, proposals) && row.lead?.qualification !== "unqualified";
  const eligible = ready ? leadCandidates(state, row, territory, rules) : [];
  const history = row.lead?.history ?? [];
  async function act(body: Record<string, unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await mutate({ id: row.id, ...body });
      saved(message);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <LeadDialog title="Detalle del lead" description={row.title} close={close}>
      <dl className="lead-detail-list">
        <div>
          <dt>Cliente</dt>
          <dd>{client}</dd>
        </div>
        <div>
          <dt>Ubicación</dt>
          <dd>{row.location}</dd>
        </div>
        <div>
          <dt>Recibido</dt>
          <dd>{formatDate(row.createdAt)}</dd>
        </div>
        <div>
          <dt>Origen</dt>
          <dd>{originLabel(row)}</dd>
        </div>
        <div>
          <dt>Contratista</dt>
          <dd>{professionalName(row.professionalId)}</dd>
        </div>
        <div>
          <dt>Situación</dt>
          <dd>
            {row.status === "awarded"
              ? "Convertido en proyecto"
              : stages[leadStage(row, proposals)]}{" "}
            · {proposals.length} cotizaciones
          </dd>
        </div>
        {row.budget !== null && (
          <div>
            <dt>Presupuesto</dt>
            <dd>
              {new Intl.NumberFormat("es", {
                style: "currency",
                currency: "USD",
              }).format(row.budget)}
            </dd>
          </div>
        )}
      </dl>
      <p className="lead-description">{row.description}</p>
      {canEdit && ready && (
        <form
          className="lead-form"
          onSubmit={(event) => {
            event.preventDefault();
            const professionalId = new FormData(event.currentTarget).get(
              "professional",
            );
            void act(
              { action: "assign-lead", professionalId },
              "Distribución guardada.",
            );
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Asignar contratista
              <select
                name="professional"
                defaultValue={
                  eligible.some(
                    ({ person }) => person.id === row.professionalId,
                  )
                    ? row.professionalId
                    : ""
                }
              >
                <option value="">Distribución general</option>
                {eligible.map(({ person, open, available }) => (
                  <option key={person.id} value={person.id}>
                    {person.name} · {open} abiertos
                    {!available ? " · fuera de reglas automáticas" : ""}
                  </option>
                ))}
              </select>
            </label>
            {!eligible.length && (
              <p>No hay contratistas con el oficio y la cobertura del lead.</p>
            )}
            <div className="lead-actions">
              <button type="submit" className="adm-button primary">
                Guardar distribución
              </button>
              <button
                type="button"
                className="adm-button"
                disabled={
                  Boolean(row.professionalId) ||
                  !eligible.some(({ available }) => available)
                }
                onClick={() =>
                  void act(
                    { action: "auto-assign-lead" },
                    "Asignación automática guardada.",
                  )
                }
              >
                Asignar automáticamente
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {canEdit && row.status === "open" && (
        <form
          className="lead-form"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void act(
              {
                action: "qualify-lead",
                qualification: data.get("qualification"),
                note: data.get("note"),
              },
              "Seguimiento guardado.",
            );
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Calificación y seguimiento
              <select
                name="qualification"
                defaultValue={row.lead?.qualification ?? "qualified"}
              >
                <option value="qualified">Calificado</option>
                <option value="following">En gestión</option>
                {distributable(row, proposals) && (
                  <option value="unqualified">No calificado</option>
                )}
              </select>
            </label>
            <label>
              Nota de seguimiento
              <textarea
                name="note"
                required
                minLength={5}
                maxLength={500}
                rows={2}
              />
            </label>
            <button className="adm-button" type="submit">
              Guardar seguimiento
            </button>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <section aria-label="Historial de distribución">
        <h3>Historial de distribución</h3>
        {history.length ? (
          <ol className="lead-history">
            {history.map((event, index) => (
              <li key={index}>
                <strong>
                  {eventLabels[event.kind]} · {event.actor}
                </strong>
                <small>{formatDate(event.at)}</small>
                {(event.previous || event.professionalId) && (
                  <p>
                    {professionalName(event.previous)} →{" "}
                    {professionalName(event.professionalId)}
                  </p>
                )}
                {event.note && <p>{event.note}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="adm-empty">
            No hay cambios de distribución registrados.
          </p>
        )}
      </section>
    </LeadDialog>
  );
}

export function LeadRulesEditor({
  initial = defaultLeadRules,
  professionals,
  close,
  saved,
}: {
  initial?: LeadRules;
  professionals: Professional[];
  close: () => void;
  saved: (message: string) => void;
}) {
  const { mutate } = useAdminOperations();
  const [paused, setPaused] = useState(initial.pausedIds);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      await mutate({
        action: "lead-rules",
        rules: {
          mode: fields.get("mode"),
          priority: fields.get("priority"),
          maxOpen: Number(fields.get("maxOpen")),
          pausedIds: paused,
        },
      });
      saved("Reglas de distribución guardadas.");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <LeadDialog
      title="Configurar distribución"
      description="La asignación automática se aplica a nuevas solicitudes generales. La ficha, el oficio y la cobertura se validan en cada asignación."
      close={close}
    >
      <form className="lead-form" onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy}>
          <label>
            Método de distribución
            <select name="mode" defaultValue={initial.mode}>
              <option value="manual">Manual</option>
              <option value="automatic">
                Automático para nuevas solicitudes
              </option>
            </select>
          </label>
          <label>
            Prioridad automática
            <select name="priority" defaultValue={initial.priority}>
              <option value="workload">Menor carga de leads abiertos</option>
              <option value="reputation">
                Mayor calificación publicada y menor carga
              </option>
            </select>
          </label>
          <label>
            Límite de leads abiertos por contratista
            <input
              name="maxOpen"
              type="number"
              min={0}
              max={1000}
              required
              defaultValue={initial.maxOpen}
            />
          </label>
          <p className="lead-note">
            Con 0 el cupo es ilimitado. Si nadie cumple las reglas automáticas,
            la solicitud sigue el flujo de distribución general.
          </p>
          <label>
            Buscar contratista para pausar
            <input
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          <div
            className="lead-paused"
            aria-label="Pausas de distribución automática"
          >
            {professionals
              .filter(
                (person) =>
                  person.publication === "published" &&
                  isUsProfessional(person) &&
                  person.name.toLowerCase().includes(filter.toLowerCase()),
              )
              .map(({ id, name }) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={paused.includes(id)}
                    onChange={(event) =>
                      setPaused(
                        event.target.checked
                          ? [...paused, id]
                          : paused.filter((value) => value !== id),
                      )
                    }
                  />
                  Pausar {name}
                </label>
              ))}
          </div>
          {error && <p role="alert">{error}</p>}
          <button className="adm-button primary" type="submit">
            {busy ? "Guardando…" : "Guardar reglas"}
          </button>
        </fieldset>
      </form>
    </LeadDialog>
  );
}
