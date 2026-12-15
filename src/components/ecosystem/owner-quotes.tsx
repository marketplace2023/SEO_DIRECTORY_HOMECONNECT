import { useState, type ReactNode } from "react";
import {
  PiFileText,
  PiMapPin,
  PiPlus,
  PiX,
  PiSealCheckFill,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { lineCents } from "@/domain/estimating";
import {
  money,
  evidenceNames,
  type Language,
  type QuoteRequest,
  type Proposal,
} from "@/domain/types";
import { categories, serviceName } from "@/data/catalog";
import { navigate, type Route } from "@/lib/navigation";
import { downloadPdf } from "@/lib/contractor-documents";
import { Panel, Empty, copy } from "./primitives";
import "./owner-compare.css";
import "./owner-quotes.css";

export function OwnerQuotes({
  language,
  route,
}: {
  language: Language;
  route: Route;
}) {
  const { state } = useStore(),
    t = copy(language);
  const requests = state.requests,
    request =
      requests.find((r) => r.id === route.params.get("request")) ??
      requests.find((r) => state.proposals.some((q) => q.requestId === r.id)) ??
      requests[0];
  if (!request)
    return (
      <Panel title={t("Presupuestos", "Estimates")}>
        <Empty
          title={t("Aún no tienes presupuestos", "No estimates yet")}
          description={t(
            "Crea una solicitud para recibir propuestas de contratistas.",
            "Create a request to receive contractor estimates.",
          )}
        >
          <a className="oc-find" href="#/workspace/owner/requests?new=1">
            {t("Nueva solicitud", "New request")} →
          </a>
        </Empty>
      </Panel>
    );
  return (
    <section className="owner-compare owner-quotes">
      <header className="oq-bar">
        <PiFileText />
        <h2>{t("Comparar presupuestos", "Compare estimates")}</h2>
      </header>
      <div className="oq-layout">
        <aside>
          <label>
            {t("Proyecto seleccionado", "Selected project")}
            <select
              value={request.id}
              onChange={(e) =>
                navigate(
                  route.path,
                  new URLSearchParams({ request: e.target.value }),
                )
              }
            >
              {requests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
          <img
            alt=""
            src={categories.find((c) => c.id === request.categoryId)?.image}
          />
          <h3>{request.title}</h3>
          <small>
            <PiMapPin />
            {request.location}
          </small>
          <h4>{t("Alcance del proyecto", "Project scope")}</h4>
          <p>{request.description}</p>
          <a
            className="oc-find"
            href={"#/workspace/owner/requests/" + request.id}
          >
            {t("Ver solicitud", "View request")} →
          </a>
        </aside>
        <QuoteTable key={request.id} request={request} language={language} />
      </div>
    </section>
  );
}

function QuoteTable({
  request,
  language,
}: {
  request: QuoteRequest;
  language: Language;
}) {
  const { state } = useStore(),
    t = copy(language),
    quotes = state.proposals.filter((q) => q.requestId === request.id);
  const [ids, setIds] = useState<string[] | null>(null),
    [error, setError] = useState("");
  const shown = [0, 1, 2].map((i) =>
    ids ? quotes.find((q) => q.id === ids[i]) : quotes[i],
  );
  function select(slot: number, id: string) {
    setIds(shown.map((q, i) => (slot === i ? id : q?.id || "")));
  }
  const person = (q: Proposal) =>
    state.professionals.find((p) => p.id === q.professionalId);
  const current = shown.filter((q): q is Proposal => !!q);
  function best(q: Proposal, key: "amount" | "days") {
    return (
      current.some((other) => other[key] > q[key]) &&
      current.every((other) => other[key] >= q[key])
    );
  }
  const lineText = (line: NonNullable<Proposal["lines"]>[number]) =>
    line.name +
    " · " +
    line.quantity +
    " " +
    line.unit +
    " × " +
    money(line.unitCents / 100, language, 2) +
    " = " +
    money(lineCents(line) / 100, language, 2);
  async function pdf(q: Proposal) {
    setError("");
    try {
      await downloadPdf(
        "home-connect-" + q.id,
        t("Presupuesto", "Estimate") + " · " + request.title,
        [
          person(q)?.name ?? q.professionalId,
          serviceName(request.serviceId, language),
          q.description,
          ...(q.lines ?? []).map(lineText),
          t("Plazo", "Duration") + " · " + q.days + " " + t("días", "days"),
          "Total USD · " + money(q.amount, language, 2),
        ],
      );
    } catch {
      setError(
        t(
          "No se pudo descargar el PDF. Vuelve a intentarlo.",
          "Could not download the PDF. Please try again.",
        ),
      );
    }
  }
  const unspecified = t("Sin especificar", "Not specified");
  const rows: [string, (q: Proposal) => ReactNode][] = [
    [
      t("Precio total (USD)", "Total price (USD)"),
      (q) => (
        <>
          <strong>{money(q.amount, language, 2)}</strong>
          {best(q, "amount") && (
            <small className="oq-best">
              {t("Mejor precio", "Lowest price")}
            </small>
          )}
        </>
      ),
    ],
    [
      t("Desglose de costos", "Cost breakdown"),
      (q) =>
        q.lines?.length ? (
          <details>
            <summary>
              {t("Ver partidas", "View items")} ({q.lines.length})
            </summary>
            <ul>
              {q.lines.map((l) => (
                <li key={l.partId}>{lineText(l)}</li>
              ))}
            </ul>
          </details>
        ) : (
          t("Sin partidas detalladas", "No itemized costs")
        ),
    ],
    [
      t("Tiempo de ejecución", "Duration"),
      (q) => (
        <>
          {q.days} {t("días", "days")}
          {best(q, "days") && (
            <small className="oq-best">
              {t("Menor plazo", "Shortest duration")}
            </small>
          )}
        </>
      ),
    ],
    [t("Alcance propuesto", "Proposed scope"), (q) => q.description],
    [t("Materiales y marcas", "Materials and brands"), () => unspecified],
    [t("Garantía de trabajo", "Work warranty"), () => unspecified],
    [
      t("Licencias y seguros", "Licenses and insurance"),
      (q) =>
        person(q)
          ?.credentials.filter((c) =>
            /licen|insurance|seguro/i.test(c.name.en + " " + c.name.es),
          )
          .map(
            (c) => c.name[language] + " · " + evidenceNames[c.status][language],
          )
          .join(", ") || unspecified,
    ],
    [t("Condiciones de pago", "Payment terms"), () => unspecified],
    [
      t("Calificación del contratista", "Contractor rating"),
      (q) => (person(q) ? "★ " + person(q)!.rating.toFixed(1) + " / 5" : "—"),
    ],
    [
      t("Estado", "Status"),
      (q) =>
        q.status === "accepted"
          ? t("Aceptado", "Accepted")
          : q.status === "declined"
            ? t("Cerrado", "Closed")
            : t("Recibido", "Received"),
    ],
  ];
  if (!quotes.length)
    return (
      <Empty
        title={t(
          "Aún no hay presupuestos para este proyecto",
          "No estimates yet for this project",
        )}
        description={t(
          "Aquí podrás compararlos cuando lleguen las propuestas.",
          "You can compare proposals here as they arrive.",
        )}
      />
    );
  return (
    <div
      className="oc-scroll"
      tabIndex={0}
      role="region"
      aria-label={t("Detalle del presupuesto", "Estimate details")}
    >
      <table>
        <thead>
          <tr>
            <th scope="col" className="oq-table-intro">
              {t("Detalle del presupuesto", "Estimate details")}
            </th>
            {shown.map((q, i) => (
              <th scope="col" key={i}>
                <div className="oc-card">
                  {q ? (
                    <>
                      <div className="oc-photo">
                        <img src={person(q)?.img} alt="" />
                        <button
                          aria-label={
                            t(
                              "Quitar de la comparación",
                              "Remove from comparison",
                            ) +
                            " " +
                            (i + 1)
                          }
                          onClick={() => select(i, "")}
                        >
                          <PiX />
                        </button>
                      </div>
                      <div className="oc-person">
                        <strong>{person(q)?.name ?? q.professionalId}</strong>
                        {person(q)?.credentials.some(
                          (c) => c.status === "verified",
                        ) && (
                          <small>
                            <PiSealCheckFill />
                            {t("Credencial verificada", "Verified credential")}
                          </small>
                        )}
                        <b>{money(q.amount, language, 2)}</b>
                      </div>
                    </>
                  ) : (
                    <div className="oc-placeholder">
                      <PiPlus />
                      {t("Añadir presupuesto", "Add estimate")}
                    </div>
                  )}
                  <select
                    aria-label={t("Presupuesto", "Estimate") + " " + (i + 1)}
                    value={q?.id || ""}
                    onChange={(e) => select(i, e.target.value)}
                  >
                    <option value="">{t("Seleccionar", "Select")}</option>
                    {quotes
                      .filter((v) => v === q || !shown.includes(v))
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {person(v)?.name} · {money(v.amount, language, 2)}
                        </option>
                      ))}
                  </select>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {shown.map((q, i) => (
                <td key={i}>{q ? value(q) : "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t("Acciones", "Actions")}</th>
            {shown.map((q, i) => (
              <td key={i}>
                {q && (
                  <>
                    <button className="oq-pdf" onClick={() => void pdf(q)}>
                      {t("Descargar PDF", "Download PDF")}
                    </button>
                    <a
                      href={
                        "#/workspace/owner/messages?" +
                        new URLSearchParams({ professional: q.professionalId })
                      }
                    >
                      {t("Contactar", "Contact")}
                    </a>
                    <a
                      href={
                        "#/workspace/owner/requests/" +
                        request.id +
                        "?" +
                        new URLSearchParams({ proposal: q.id })
                      }
                    >
                      {q.status === "submitted" && request.status === "open"
                        ? t("Seleccionar presupuesto", "Select estimate")
                        : t("Ver propuesta", "View proposal")}
                    </a>
                  </>
                )}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
