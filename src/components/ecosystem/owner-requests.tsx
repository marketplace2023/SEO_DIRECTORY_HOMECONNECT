import { useState } from "react";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  PiClipboardText,
  PiX,
  PiPlus,
  PiWrench,
  PiStack,
  PiCurrencyDollar,
  PiClock,
  PiCalendar,
  PiCertificate,
  PiPackage,
  PiShieldCheck,
  PiStar,
  PiChatDots,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import {
  money,
  evidenceNames,
  type Professional,
  type Proposal,
  type QuoteRequest,
  type Language,
} from "@/domain/types";
import { categories, serviceName } from "@/data/catalog";
import { ReviewCount } from "./owner-compare";
import { copy } from "./primitives";

type Option = {
  key: string;
  request: QuoteRequest;
  proposal?: Proposal;
  person?: Professional;
};
export function OwnerRequests({ language }: { language: Language }) {
  const { state } = useStore(),
    t = copy(language);
  const options: Option[] = state.requests.flatMap((r) => {
    const proposals = state.proposals.filter((q) => q.requestId === r.id);
    const make = (q?: Proposal) => ({
      key: q ? "proposal-" + q.id : "request-" + r.id,
      request: r,
      proposal: q,
      person: state.professionals.find(
        (p) => p.id === (q?.professionalId ?? r.professionalId),
      ),
    });
    return proposals.length ? proposals.map(make) : [make()];
  });
  const [selection, setSelection] = useState<string[] | null>(null);
  if (!options.length) return null;
  const defaults = [
    ...options.filter((o) => o.proposal),
    ...options.filter((o) => !o.proposal),
  ];
  const selected = [0, 1, 2].map((i) =>
    selection ? options.find((o) => o.key === selection[i]) : defaults[i],
  );
  function change(slot: number, id: string) {
    setSelection(selected.map((v, i) => (i === slot ? id : v?.key || "")));
  }
  const unspecified = t("Sin especificar", "Not specified"),
    pending = t("Pendiente de propuesta", "Awaiting proposal");
  const criteria: {
    icon: IconType;
    label: string;
    value: (o: Option) => ReactNode;
  }[] = [
    {
      icon: PiWrench,
      label: t("Servicio solicitado", "Requested service"),
      value: (o) => serviceName(o.request.serviceId, language),
    },
    {
      icon: PiStack,
      label: t("Alcance propuesto", "Proposed scope"),
      value: (o) => o.proposal?.description || pending,
    },
    {
      icon: PiCurrencyDollar,
      label: t("Precio total (USD)", "Total price (USD)"),
      value: (o) =>
        o.proposal ? (
          <strong>{money(o.proposal.amount, language, 2)}</strong>
        ) : (
          pending
        ),
    },
    {
      icon: PiClock,
      label: t("Tiempo estimado", "Estimated duration"),
      value: (o) =>
        o.proposal ? o.proposal.days + " " + t("días", "days") : pending,
    },
    {
      icon: PiCalendar,
      label: t("Inicio disponible", "Available start"),
      value: () => unspecified,
    },
    {
      icon: PiCertificate,
      label: t("Garantía de trabajo", "Work warranty"),
      value: () => unspecified,
    },
    {
      icon: PiPackage,
      label: t("Partidas incluidas", "Included items"),
      value: (o) =>
        o.proposal?.lines?.map((l) => l.name).join(", ") || unspecified,
    },
    {
      icon: PiShieldCheck,
      label: t("Licencias y seguros", "Licenses and insurance"),
      value: (o) =>
        o.person?.credentials
          .filter((c) =>
            /licen|insurance|seguro/i.test(c.name.es + " " + c.name.en),
          )
          .map(
            (c) => c.name[language] + " · " + evidenceNames[c.status][language],
          )
          .join(", ") || unspecified,
    },
    {
      icon: PiStar,
      label: t("Calificación del contratista", "Contractor rating"),
      value: (o) =>
        o.person ? (
          <strong className="oc-rating">
            ★ {o.person.rating.toFixed(1)} / 5
          </strong>
        ) : (
          "—"
        ),
    },
    {
      icon: PiChatDots,
      label: t("Reseñas del contratista", "Contractor reviews"),
      value: (o) =>
        o.person ? (
          <ReviewCount key={o.person.id} id={o.person.id} language={language} />
        ) : (
          "—"
        ),
    },
  ];
  return (
    <section className="owner-compare owner-requests">
      <div
        className="oc-scroll"
        tabIndex={0}
        role="region"
        aria-label={t("Comparar solicitudes", "Compare requests")}
      >
        <table>
          <thead>
            <tr>
              <th className="oc-intro" scope="col">
                <PiClipboardText />
                <h2>{t("Comparar solicitudes", "Compare requests")}</h2>
                <p>
                  {t(
                    "Contrasta hasta tres opciones por alcance, precio y plazo antes de elegir una propuesta.",
                    "Compare up to three options by scope, price and duration before choosing a proposal.",
                  )}
                </p>
                <a className="oc-find" href="#/workspace/owner/requests?new=1">
                  {t("Nueva solicitud", "New request")} →
                </a>
              </th>
              {selected.map((o, i) => (
                <th key={i} scope="col">
                  <div className="oc-card">
                    {o ? (
                      <>
                        <div className="oc-photo">
                          <img
                            src={
                              categories.find(
                                (c) => c.id === o.request.categoryId,
                              )?.image || o.person?.img
                            }
                            alt=""
                          />
                          <span>
                            {t("Solicitud", "Request")}{" "}
                            {String.fromCharCode(65 + i)}
                          </span>
                          <button
                            aria-label={
                              t(
                                "Quitar de la comparación: ",
                                "Remove from comparison: ",
                              ) + o.request.title
                            }
                            onClick={() => change(i, "")}
                          >
                            <PiX />
                          </button>
                        </div>
                        <div className="oc-person">
                          <strong>{o.request.title}</strong>
                          <small>{o.person?.name || pending}</small>
                        </div>
                      </>
                    ) : (
                      <div className="oc-placeholder">
                        <PiPlus />
                        {t("Añadir solicitud", "Add request")}
                      </div>
                    )}
                    <select
                      aria-label={
                        t("Seleccionar opción", "Select option") + " " + (i + 1)
                      }
                      value={o?.key || ""}
                      onChange={(e) => change(i, e.target.value)}
                    >
                      <option value="">
                        {t("Seleccionar opción", "Select option")}
                      </option>
                      {options
                        .filter((v) => v === o || !selected.includes(v))
                        .map((v) => (
                          <option key={v.key} value={v.key}>
                            {v.request.title}
                            {v.person ? " · " + v.person.name : ""}
                          </option>
                        ))}
                    </select>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="oc-criteria-band">
              <th colSpan={4}>
                {t("Detalle de la solicitud", "Request details")}
              </th>
            </tr>
            {criteria.map(({ icon: Icon, label, value }) => (
              <tr key={label}>
                <th scope="row">
                  <span>
                    <Icon />
                    {label}
                  </span>
                </th>
                {selected.map((o, i) => (
                  <td key={i}>{o ? value(o) : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t("Acciones", "Actions")}</th>
              {selected.map((o, i) => {
                const detail = o
                  ? "#/workspace/owner/requests/" +
                    encodeURIComponent(o.request.id)
                  : "";
                return (
                  <td key={i}>
                    {o && (
                      <>
                        <a href={detail}>
                          {t("Ver solicitud", "View request")}
                        </a>
                        {o.proposal && (
                          <a
                            href={
                              detail +
                              "?proposal=" +
                              encodeURIComponent(o.proposal.id)
                            }
                          >
                            {t("Revisar propuesta", "Review proposal")}
                          </a>
                        )}
                        {o.person && (
                          <a
                            className="or-contact"
                            href={
                              "#/workspace/owner/messages?" +
                              new URLSearchParams({ professional: o.person.id })
                            }
                          >
                            {t(
                              "Contactar al contratista",
                              "Contact contractor",
                            )}
                          </a>
                        )}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
