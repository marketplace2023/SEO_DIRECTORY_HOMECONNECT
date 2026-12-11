import { useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AdminAd } from "@/domain/admin-operations";
import { adChannels, adObjectives, emptyAdMetrics } from "@/domain/advertising";
import type { Territory } from "@/domain/coverage-network";
import { subscriptionDay } from "@/domain/subscriptions";
import { useAdminOperations } from "../operations/admin-provider";

const measureLabels = {
  impressions: "Impresiones",
  clicks: "Clics",
  leads: "Leads",
  calls: "Llamadas",
  appointments: "Citas",
  conversions: "Conversiones",
  spend: "Inversión USD",
  revenue: "Ingresos atribuidos USD",
} as const;
export type AdEdit =
  { type: "edit"; ad?: AdminAd } | { type: "archive" | "measure"; ad: AdminAd };
const titleFor = (editor: AdEdit) =>
  editor.type === "edit"
    ? editor.ad
      ? "Editar campaña"
      : "Nueva campaña"
    : editor.type === "archive"
      ? "Archivar campaña"
      : "Registrar resultados";
const cents = (value: FormDataEntryValue | null) =>
  Math.round(Number(value) * 100);

export function AdEditor({
  editor,
  territory,
  people,
  close,
  saved,
}: {
  editor: AdEdit;
  territory: Territory;
  people: { id: string; name: string }[];
  close: () => void;
  saved: () => void;
}) {
  const { mutate } = useAdminOperations();
  const ad = editor.ad;
  const today = subscriptionDay();
  const [day, setDay] = useState(ad && ad.end < today ? ad.end : today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [zone, setZone] = useState(ad?.zone ?? "");
  const [zip, setZip] = useState(ad?.zip ?? "");
  const record = ad?.measurements?.find(({ date }) => date === day);
  const zips = territory.zips.filter(
    (row) =>
      row.active &&
      row.status !== "hidden" &&
      row.status !== "inactive" &&
      (!zone ||
        territory.cities.find(({ id }) => id === row.cityId)?.zoneId === zone),
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (editor.type === "edit")
        await mutate({
          action: "ad",
          id: ad?.id,
          title: data.get("title"),
          offer: data.get("offer"),
          professionalId: ad?.measurements?.length
            ? ad.professionalId
            : data.get("professional"),
          channel: data.get("channel"),
          objective: data.get("objective"),
          budgetCents: cents(data.get("budget")),
          zone,
          zip,
          audience: data.get("audience"),
          keywords: data.get("keywords"),
          start: data.get("start"),
          end: data.get("end"),
          active: data.has("active"),
        });
      else if (editor.type === "archive")
        await mutate({
          action: "ad-status",
          id: editor.ad.id,
          status: "archived",
        });
      else
        await mutate({
          action: "ad-measurement",
          id: editor.ad.id,
          measurement: {
            date: day,
            ...Object.fromEntries(
              Object.keys(emptyAdMetrics).map((key) => [
                key,
                key === "spend" || key === "revenue"
                  ? cents(data.get(key))
                  : Number(data.get(key)),
              ]),
            ),
          },
        });
      saved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="plans-dialog">
        <DialogTitle>{titleFor(editor)}</DialogTitle>
        <DialogDescription>
          {editor.type === "edit"
            ? "Configura la vigencia, el canal, el presupuesto y la audiencia."
            : ad?.title}
        </DialogDescription>
        <form className="plans-form" onSubmit={(event) => void submit(event)}>
          <fieldset disabled={busy}>
            {editor.type === "edit" && (
              <>
                <label>
                  Título de campaña
                  <input
                    name="title"
                    required
                    minLength={2}
                    maxLength={110}
                    defaultValue={ad?.title}
                  />
                </label>
                <label>
                  Contratista
                  <select
                    name="professional"
                    required
                    defaultValue={ad?.professionalId ?? ""}
                    disabled={Boolean(ad?.measurements?.length)}
                  >
                    <option value="" disabled>
                      Selecciona un contratista
                    </option>
                    {people.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Oferta especial (opcional)
                  <input name="offer" maxLength={180} defaultValue={ad?.offer ?? ""} />
                </label>
                <div className="plans-form-grid">
                  <label>
                    Canal
                    <select
                      name="channel"
                      defaultValue={ad?.channel ?? "marketplace"}
                    >
                      {Object.entries(adChannels).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Objetivo
                    <select
                      name="objective"
                      defaultValue={ad?.objective ?? "leads"}
                    >
                      {Object.entries(adObjectives).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Inicio
                    <input
                      name="start"
                      type="date"
                      defaultValue={ad?.start ?? today}
                      required
                    />
                  </label>
                  <label>
                    Fin
                    <input
                      name="end"
                      type="date"
                      defaultValue={ad?.end}
                      required
                    />
                  </label>
                  <label>
                    Zona
                    <select
                      value={zone}
                      onChange={(event) => {
                        setZone(event.target.value);
                        setZip("");
                      }}
                    >
                      <option value="">Todas</option>
                      {territory.zones
                        .filter((row) => row.status === "active")
                        .map(({ id, name }) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    ZIP
                    <select
                      value={zip}
                      onChange={(event) => setZip(event.target.value)}
                    >
                      <option value="">Todos</option>
                      {zips.map((row) => (
                        <option key={row.zip}>{row.zip}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Presupuesto USD
                  <input
                    name="budget"
                    type="number"
                    min={0}
                    max={1000000}
                    step=".01"
                    defaultValue={(ad?.budgetCents ?? 0) / 100}
                    required
                  />
                </label>
                <small>
                  Un presupuesto de 0 indica que no hay límite configurado.
                </small>
                <label>
                  Audiencia e intereses
                  <input
                    name="audience"
                    maxLength={250}
                    defaultValue={ad?.audience}
                  />
                </label>
                <label>
                  Palabras clave
                  <input
                    name="keywords"
                    maxLength={250}
                    defaultValue={ad?.keywords}
                  />
                </label>
                <label className="plans-check">
                  <input
                    type="checkbox"
                    name="active"
                    defaultChecked={ad?.active ?? true}
                  />{" "}
                  Campaña activa
                </label>
              </>
            )}
            {editor.type === "archive" && (
              <p>
                Se retira la campaña de las ubicaciones públicas y se conserva
                su historial.
              </p>
            )}
            {editor.type === "measure" && (
              <>
                <label>
                  Fecha de medición
                  <input
                    type="date"
                    min={editor.ad.start}
                    max={editor.ad.end < today ? editor.ad.end : today}
                    value={day}
                    onChange={(event) => setDay(event.target.value)}
                    required
                  />
                </label>
                <p>
                  {record
                    ? "Estás editando los resultados de este día."
                    : "Registra resultados observados. Cada fecha tiene un registro."}
                </p>
                <div className="plans-form-grid" key={day}>
                  {Object.entries(measureLabels).map(([key, label]) => {
                    const money = key === "spend" || key === "revenue";
                    const value =
                      record?.[key as keyof typeof emptyAdMetrics] ?? 0;
                    return (
                      <label key={key}>
                        {label}
                        <input
                          name={key}
                          type="number"
                          min={0}
                          max={money ? 1000000 : 100000000}
                          step={money ? ".01" : "1"}
                          required
                          defaultValue={money ? value / 100 : value}
                        />
                      </label>
                    );
                  })}
                </div>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button
              type="submit"
              className="adm-button primary"
              disabled={busy}
            >
              {busy
                ? "Guardando…"
                : editor.type === "archive"
                  ? "Confirmar archivo"
                  : editor.type === "measure"
                    ? "Guardar resultados"
                    : ad
                      ? "Guardar campaña"
                      : "Crear campaña"}
            </button>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
