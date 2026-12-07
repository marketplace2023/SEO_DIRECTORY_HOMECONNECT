import { useState, type FormEvent } from "react";
import type {
  ApuCatalogEntry,
  WorkResource,
} from "@/domain/contractor-estimates";
import { copy } from "@/components/ecosystem/primitives";
import { money, type Language } from "@/domain/types";

const member = { role: "", count: 1, rateCents: 0 };
export function ApuResourceCatalog({
  kind,
  entries,
  language,
  save,
  onError,
}: {
  kind: WorkResource["kind"];
  entries: ApuCatalogEntry[];
  language: Language;
  save: (body: Record<string, unknown>) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const t = copy(language),
    [edit, setEdit] = useState<ApuCatalogEntry | "new">(),
    [crew, setCrew] = useState<NonNullable<ApuCatalogEntry["crew"]>>([]),
    [busy, setBusy] = useState(false),
    [remove, setRemove] = useState("");
  const title =
    kind === "labor"
      ? t("Cuadrillas", "Crews")
      : kind === "equipment"
        ? t("Equipos y herramientas", "Equipment and tools")
        : t("Catálogo de insumos", "Material catalog");
  function begin(value: ApuCatalogEntry | "new") {
    setEdit(value);
    setCrew(value === "new" ? [] : (value.crew ?? []));
    setRemove("");
    onError("");
  }
  async function run(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      await save(body);
      setEdit(undefined);
      setRemove("");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run({
      action: "apu-resource",
      id: edit && edit !== "new" ? edit.id : undefined,
      kind,
      description: data.get("name"),
      unit: data.get("unit"),
      rateCents: crew.length ? 1 : Math.round(Number(data.get("rate")) * 100),
      crew: crew.length ? crew : undefined,
    });
  }
  const selected = edit === "new" ? undefined : edit;
  return (
    <section className="apu-panel">
      <h2>{title}</h2>
      <div className="apu-pad apu-flow">
        <div className="apu-actions">
          <button
            className="apu-primary"
            disabled={busy}
            onClick={() => begin("new")}
          >
            {kind === "labor"
              ? t("Nueva cuadrilla", "New crew")
              : t("Nuevo recurso", "New resource")}
          </button>
        </div>
        {edit && (
          <form
            onSubmit={submit}
            key={selected?.id ?? "new"}
            className="apu-flow"
          >
            <div className="apu-fields">
              <label>
                {t("Nombre", "Name")}
                <input
                  name="name"
                  required
                  maxLength={160}
                  defaultValue={selected?.description}
                />
              </label>
              <label>
                {t("Unidad", "Unit")}
                <input
                  name="unit"
                  required
                  maxLength={20}
                  defaultValue={
                    selected?.unit ??
                    (kind === "labor" ? t("jornada", "shift") : "")
                  }
                />
              </label>
              {!crew.length && (
                <label>
                  {t("Tarifa USD", "Rate USD")}
                  <input
                    name="rate"
                    type="number"
                    min="0.01"
                    max="1000000"
                    step="0.01"
                    required
                    defaultValue={
                      selected ? selected.rateCents / 100 : undefined
                    }
                  />
                </label>
              )}
            </div>
            {kind === "labor" && (
              <>
                {crew.map((row, i) => (
                  <fieldset className="apu-fields" key={i}>
                    <legend>
                      {t("Integrante", "Crew role")} {i + 1}
                    </legend>
                    <label>
                      {t("Oficio", "Trade")}
                      <input
                        required
                        maxLength={80}
                        value={row.role}
                        onChange={(e) => change(i, { role: e.target.value })}
                      />
                    </label>
                    <label>
                      {t("Personas", "People")}
                      <input
                        type="number"
                        required
                        min="1"
                        max="100"
                        value={row.count || ""}
                        onChange={(e) =>
                          change(i, { count: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      {t(
                        "Tarifa por persona y jornada (USD)",
                        "Rate per person per shift (USD)",
                      )}
                      <input
                        type="number"
                        required
                        min="0.01"
                        max="1000000"
                        step=".01"
                        value={row.rateCents / 100 || ""}
                        onChange={(e) =>
                          change(i, {
                            rateCents: Math.round(Number(e.target.value) * 100),
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setCrew(crew.filter((_, index) => index !== i))
                      }
                    >
                      {t("Quitar integrante", "Remove role")}
                    </button>
                  </fieldset>
                ))}
                <div className="apu-actions">
                  <button
                    type="button"
                    disabled={crew.length >= 30}
                    onClick={() => setCrew([...crew, member])}
                  >
                    {t("Añadir oficio a la cuadrilla", "Add crew role")}
                  </button>
                  {!!crew.length && (
                    <strong>
                      {t(
                        "Total de la cuadrilla por jornada",
                        "Crew total per shift",
                      )}{" "}
                      ·{" "}
                      {money(
                        crew.reduce(
                          (sum, m) => sum + m.count * m.rateCents,
                          0,
                        ) / 100,
                        language,
                        2,
                      )}
                    </strong>
                  )}
                </div>
              </>
            )}
            <div className="apu-actions">
              <button className="apu-primary" disabled={busy}>
                {t("Guardar recurso", "Save resource")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEdit(undefined)}
              >
                {t("Cancelar", "Cancel")}
              </button>
            </div>
          </form>
        )}
        {entries.length ? (
          <ul className="apu-records">
            {entries.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.description}</strong>
                  <small>
                    {money(entry.rateCents / 100, language, 2)} / {entry.unit}
                    {entry.crew?.length
                      ? " · " +
                        entry.crew.map((m) => m.count + " " + m.role).join(", ")
                      : ""}
                  </small>
                </div>
                <div className="apu-actions">
                  <button disabled={busy} onClick={() => begin(entry)}>
                    {t("Editar", "Edit")}
                  </button>
                  {remove === entry.id ? (
                    <>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run({
                            action: "remove-apu-resource",
                            id: entry.id,
                          })
                        }
                      >
                        {t("Confirmar eliminación", "Confirm removal")}
                      </button>
                      <button disabled={busy} onClick={() => setRemove("")}>
                        {t("Cancelar", "Cancel")}
                      </button>
                    </>
                  ) : (
                    <button disabled={busy} onClick={() => setRemove(entry.id)}>
                      {t("Eliminar", "Delete")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {t(
              "Todavía no tienes recursos en este catálogo.",
              "There are no resources in this catalog yet.",
            )}
          </p>
        )}
      </div>
    </section>
  );
  function change(index: number, value: Partial<typeof member>) {
    setCrew((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...value } : row)),
    );
  }
}
