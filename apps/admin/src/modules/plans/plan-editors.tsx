import { useState, type FormEvent, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AdminPlan, AdminSubscription } from "@/domain/admin-operations";
import {
  daysFrom,
  priceForPlan,
  subscriptionDay,
} from "@/domain/subscriptions";
import { useAdminOperations } from "../operations/admin-provider";

export const planPrice = (cents: number) =>
  new Intl.NumberFormat("es", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
const activities = {
  assigned: "Asignación",
  edited: "Edición",
  renewed: "Renovación",
  suspended: "Suspensión",
  resumed: "Reactivación",
  cancelled: "Cancelación",
};

function Editor({
  title,
  description,
  children,
  close,
}: {
  title: string;
  description: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="plans-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function ActionForm({
  build,
  children,
  label,
  saved,
}: {
  build: (fields: FormData) => Record<string, unknown>;
  children?: ReactNode;
  label: string;
  saved: () => void;
}) {
  const { mutate } = useAdminOperations();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await mutate(build(new FormData(event.currentTarget)));
      saved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="plans-form" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={busy}>
        {children}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="adm-button primary">
          {busy ? "Guardando…" : label}
        </button>
      </fieldset>
    </form>
  );
}

export function PlanEditor({
  plan,
  referenced,
  close,
  saved,
}: {
  plan?: AdminPlan;
  referenced: boolean;
  close: () => void;
  saved: (text: string) => void;
}) {
  const [promotion, setPromotion] = useState(Boolean(plan?.promotion));
  const [deleting, setDeleting] = useState(false);
  return (
    <Editor
      title={deleting ? "Eliminar plan" : plan ? "Editar plan" : "Nuevo plan"}
      description={
        deleting
          ? `Se eliminará «${plan?.name}» del catálogo.`
          : "Configura el precio, los beneficios y la disponibilidad del plan."
      }
      close={close}
    >
      {deleting ? (
        <ActionForm
          label="Confirmar eliminación"
          build={() => ({ action: "delete-plan", id: plan?.id })}
          saved={() => saved("Plan eliminado.")}
        >
          <button
            type="button"
            className="adm-button"
            onClick={() => setDeleting(false)}
          >
            Volver a edición
          </button>
        </ActionForm>
      ) : (
        <>
          <ActionForm
            label={plan ? "Guardar plan" : "Crear plan"}
            saved={() => saved("Plan guardado.")}
            build={(data) => ({
              action: "plan",
              id: plan?.id,
              name: data.get("name"),
              description: data.get("description"),
              cents: Math.round(Number(data.get("cents")) * 100),
              billingInterval: data.get("interval"),
              serviceLimit: data.get("limit")
                ? Number(data.get("limit"))
                : null,
              benefits: String(data.get("benefits") ?? "")
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
              vip: data.has("vip"),
              active: data.has("active"),
              promotion: promotion
                ? {
                    percent: Number(data.get("discount")),
                    from: data.get("from"),
                    until: data.get("until"),
                  }
                : null,
            })}
          >
            <label>
              Nombre del plan
              <input
                name="name"
                required
                minLength={2}
                maxLength={110}
                defaultValue={plan?.name}
              />
            </label>
            <div className="plans-form-grid">
              <label>
                Precio USD
                <input
                  name="cents"
                  type="number"
                  required
                  min="0"
                  max="1000000"
                  step=".01"
                  defaultValue={plan ? plan.cents / 100 : ""}
                />
              </label>
              <label>
                Periodicidad
                <select
                  name="interval"
                  defaultValue={plan?.billingInterval ?? "month"}
                >
                  <option value="month">Mensual</option>
                  <option value="year">Anual</option>
                </select>
              </label>
            </div>
            <label>
              Descripción
              <textarea
                name="description"
                maxLength={450}
                rows={2}
                defaultValue={plan?.description}
              />
            </label>
            <label>
              Beneficios, uno por línea
              <textarea
                name="benefits"
                rows={3}
                maxLength={2620}
                defaultValue={plan?.benefits?.join("\n")}
              />
            </label>
            <label>
              Límite de oficios del plan
              <input
                name="limit"
                type="number"
                min={1}
                max={10000}
                placeholder="Sin límite indicado"
                defaultValue={plan?.serviceLimit ?? ""}
              />
            </label>
            <label className="plans-check">
              <input name="vip" type="checkbox" defaultChecked={plan?.vip} />{" "}
              Incluye acceso anticipado VIP
            </label>
            <label className="plans-check">
              <input
                name="active"
                type="checkbox"
                defaultChecked={plan?.active ?? true}
              />{" "}
              Disponible para nuevas asignaciones
            </label>
            <label className="plans-check">
              <input
                type="checkbox"
                checked={promotion}
                onChange={(event) => setPromotion(event.target.checked)}
              />{" "}
              Aplicar promoción
            </label>
            {promotion && (
              <div className="plans-form-grid plans-promotion">
                <label>
                  Descuento (%)
                  <input
                    name="discount"
                    type="number"
                    min={1}
                    max={100}
                    required
                    defaultValue={plan?.promotion?.percent}
                  />
                </label>
                <label>
                  Inicio de promoción
                  <input
                    name="from"
                    type="date"
                    required
                    defaultValue={plan?.promotion?.from ?? subscriptionDay()}
                  />
                </label>
                <label>
                  Fin de promoción
                  <input
                    name="until"
                    type="date"
                    required
                    defaultValue={plan?.promotion?.until}
                  />
                </label>
              </div>
            )}
          </ActionForm>
          {plan && !referenced && (
            <button
              type="button"
              className="adm-button"
              onClick={() => setDeleting(true)}
            >
              Eliminar plan
            </button>
          )}
        </>
      )}
    </Editor>
  );
}

function suggestedEnd(start: string, interval?: AdminPlan["billingInterval"]) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return "";
  const date = new Date(start + "T00:00:00Z");
  const expectedDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + (interval === "year" ? 12 : 1));
  const last = new Date(date.getTime());
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(expectedDay, last.getUTCDate()) - 1);
  return date.toISOString().slice(0, 10);
}

export function SubscriptionEditor({
  row,
  mode,
  professionalId,
  plans,
  professionals,
  close,
  saved,
}: {
  row?: AdminSubscription;
  mode: "new" | "edit" | "renew";
  professionalId?: string;
  plans: AdminPlan[];
  professionals: { id: string; name: string }[];
  close: () => void;
  saved: (text: string) => void;
}) {
  const available = plans.filter(
    (plan) => plan.active || (mode === "edit" && row?.planId === plan.id),
  );
  const [planId, setPlanId] = useState(
    available.find(({ id }) => id === row?.planId)?.id ??
      available[0]?.id ??
      "",
  );
  const plan = available.find(({ id }) => id === planId);
  const today = subscriptionDay();
  const minStart =
    row && mode === "renew"
      ? [today, daysFrom(row.end, 1)].sort()[1]
      : undefined;
  const [start, setStart] = useState(
    mode === "edit" ? (row?.start ?? today) : (minStart ?? today),
  );
  const [end, setEnd] = useState(
    mode === "edit"
      ? (row?.end ?? "")
      : suggestedEnd(start, plan?.billingInterval),
  );
  const id = row?.professionalId ?? professionalId;
  const quote = plan && priceForPlan(plan, start);
  const unchanged = mode === "edit" && row?.planId === planId;
  const caption =
    mode === "renew"
      ? "Renovar suscripción"
      : mode === "edit"
        ? "Guardar suscripción"
        : "Asignar suscripción";
  return (
    <Editor
      title={caption}
      description={
        mode === "renew"
          ? "Registra un nuevo período y conserva el anterior en el historial."
          : "Selecciona un plan y define el período de vigencia."
      }
      close={close}
    >
      <ActionForm
        label={caption}
        saved={() =>
          saved(
            mode === "renew"
              ? "Renovación registrada."
              : "Suscripción guardada.",
          )
        }
        build={(fields) => ({
          action: "subscription",
          id: mode === "edit" ? row?.id : undefined,
          renewedFrom: mode === "renew" ? row?.id : undefined,
          professionalId: id || fields.get("professional"),
          planId,
          start,
          end,
        })}
      >
        {id ? (
          <p>
            <strong>Contratista</strong>{" "}
            {professionals.find((person) => person.id === id)?.name ?? id}
          </p>
        ) : (
          <label>
            Contratista
            <select name="professional" required defaultValue="">
              <option value="" disabled>
                Selecciona un contratista
              </option>
              {professionals.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Plan
          <select
            value={planId}
            required
            onChange={(event) => {
              setPlanId(event.target.value);
              if (mode !== "edit")
                setEnd(
                  suggestedEnd(
                    start,
                    available.find(({ id }) => id === event.target.value)
                      ?.billingInterval,
                  ),
                );
            }}
          >
            {available.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <div className="plans-form-grid">
          <label>
            Fecha de inicio
            <input
              type="date"
              required
              min={minStart}
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
                if (mode !== "edit")
                  setEnd(
                    suggestedEnd(event.target.value, plan?.billingInterval),
                  );
              }}
            />
          </label>
          <label>
            Fecha de fin
            <input
              type="date"
              min={start}
              required
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
        </div>
        <p>
          Precio acordado{" "}
          {unchanged
            ? row?.agreedCents === undefined
              ? "sin registro"
              : planPrice(row.agreedCents)
            : quote
              ? planPrice(quote.cents)
              : "—"}
          {!unchanged &&
            Boolean(quote?.discount) &&
            ` · ${quote?.discount}% de descuento`}
        </p>
      </ActionForm>
    </Editor>
  );
}

export function SubscriptionHistory({
  row,
  company,
  plan,
  state,
  canEdit,
  close,
  saved,
}: {
  row: AdminSubscription;
  company: string;
  plan: string;
  state: string;
  canEdit: boolean;
  close: () => void;
  saved: (text: string) => void;
}) {
  const [operation, setOperation] = useState<
    "" | "suspend" | "resume" | "cancel"
  >("");
  const label =
    operation === "cancel"
      ? "Confirmar cancelación"
      : operation === "resume"
        ? "Confirmar reactivación"
        : "Confirmar suspensión";
  return (
    <Editor
      title="Detalle de suscripción"
      description={`${company} · ${plan}`}
      close={close}
    >
      <p>
        {state} · {row.start} a {row.end}
      </p>
      <p>
        Precio acordado{" "}
        {row.agreedCents === undefined
          ? "sin registro"
          : planPrice(row.agreedCents)}
      </p>
      {canEdit && !row.cancelledAt && row.end >= subscriptionDay() && (
        <div className="plans-actions">
          <button
            type="button"
            className="adm-button"
            onClick={() => setOperation(row.suspendedAt ? "resume" : "suspend")}
          >
            {row.suspendedAt ? "Reactivar" : "Suspender"}
          </button>
          <button
            type="button"
            className="adm-button"
            onClick={() => setOperation("cancel")}
          >
            Cancelar suscripción
          </button>
        </div>
      )}
      {operation && (
        <ActionForm
          key={operation}
          label={label}
          build={(fields) => ({
            action:
              operation === "cancel"
                ? "end-subscription"
                : "set-subscription-status",
            id: row.id,
            status: operation === "suspend" ? "suspended" : "active",
            note: fields.get("note"),
          })}
          saved={() => saved("Estado de suscripción actualizado.")}
        >
          {operation === "cancel" ? (
            <p>
              La cancelación termina la vigencia y conserva el historial del
              período.
            </p>
          ) : (
            <label>
              Motivo del cambio
              <textarea
                name="note"
                required
                minLength={5}
                maxLength={500}
                rows={2}
              />
            </label>
          )}
        </ActionForm>
      )}
      <h3>Historial de la suscripción</h3>
      {row.history?.length ? (
        <ol className="plans-history">
          {row.history.map((event, index) => (
            <li key={index}>
              <strong>
                {activities[event.action]} · {event.actor}
              </strong>
              <small>{new Date(event.at).toLocaleString("es")}</small>
              {event.note && <p>{event.note}</p>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="adm-empty">
          Este período no tiene movimientos registrados.
        </p>
      )}
    </Editor>
  );
}
