import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { money, type Language } from "@/domain/types";
import { Panel, Empty, copy } from "./primitives";

export function OwnerActivity({
  section,
  language,
}: {
  section: string;
  language: Language;
}) {
  const { state } = useStore(),
    { user } = useAuth(),
    t = copy(language);
  const requests = state.requests.filter((r) => r.ownerId === user?.id);
  const owned = new Map(requests.map((r) => [r.id, r]));
  const projects = state.projects.filter((p) => owned.has(p.requestId));
  const rows: { href: string; title: string; detail: string }[] = [];
  let title = "",
    empty = "";
  if (section === "agenda") {
    title = t("Agenda", "Schedule");
    empty = t(
      "Tus solicitudes con fecha deseada aparecerán aquí.",
      "Requests with a preferred date will appear here.",
    );
    for (const r of requests
      .filter((r) => r.date && r.status !== "cancelled")
      .sort((a, b) => a.date.localeCompare(b.date)))
      rows.push({
        href: "requests/" + r.id,
        title: r.title,
        detail: t("Fecha deseada", "Preferred date") + " · " + r.date,
      });
  } else if (section === "documents") {
    title = t("Documentos", "Documents");
    empty = t(
      "Tus archivos se organizan por solicitud. Publica una solicitud para añadir documentos.",
      "Files are organized by request. Post a request to add documents.",
    );
    for (const r of requests)
      rows.push({
        href: "requests/" + r.id,
        title: r.title,
        detail: t(
          "Ver imágenes y documentos de la solicitud",
          "View request images and documents",
        ),
      });
  } else if (section === "reviews") {
    title = t("Reseñas", "Reviews");
    empty = t(
      "Aquí podrás reseñar tus proyectos completados.",
      "You can review completed projects here.",
    );
    for (const p of projects.filter((p) => p.status === "completed"))
      rows.push({
        href: "projects/" + p.id,
        title: p.title,
        detail: t("Ver entrega y reseña", "View delivery and review"),
      });
  } else if (section === "billing") {
    title = t("Pagos y facturas", "Payments and invoices");
    empty = t(
      "Aquí aparecerán los proyectos con un presupuesto aceptado.",
      "Projects with an accepted estimate will appear here.",
    );
    for (const p of projects) {
      const invoice = state.proposals.some(
        (q) => q.id === p.proposalId && q.contractorEstimateId,
      );
      rows.push({
        href: invoice ? "projects/" + p.id : "/cart",
        title: p.title,
        detail:
          money(p.amount, language, 2) +
          " · " +
          (invoice
            ? t("Ver facturas", "View invoices")
            : t("Ver cotización en el carrito", "View estimate in cart")),
      });
    }
  } else {
    const approval = section === "approvals";
    title = approval
      ? t("Aprobaciones", "Approvals")
      : t("Presupuestos", "Estimates");
    empty = approval
      ? t(
          "No tienes propuestas pendientes de aprobación.",
          "You have no proposals awaiting approval.",
        )
      : t(
          "Aquí verás los presupuestos que recibas.",
          "Estimates you receive will appear here.",
        );
    for (const q of state.proposals) {
      const request = owned.get(q.requestId);
      if (
        !request ||
        (approval && (q.status !== "submitted" || request.status !== "open"))
      )
        continue;
      const person = state.professionals.find((p) => p.id === q.professionalId);
      rows.push({
        href: "requests/" + q.requestId,
        title: request.title,
        detail: [
          person?.name,
          money(q.amount, language, 2),
          q.status === "accepted"
            ? t("Aceptado", "Accepted")
            : q.status === "submitted"
              ? t("Por revisar", "Awaiting review")
              : t("Cerrado", "Closed"),
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }
    if (approval)
      for (const p of projects.filter((p) =>
        state.proposals.some(
          (q) => q.id === p.proposalId && q.contractorEstimateId,
        ),
      ))
        rows.push({
          href: "projects/" + p.id,
          title: p.title,
          detail: t(
            "Revisar cambios y valuaciones de obra",
            "Review project changes and valuations",
          ),
        });
  }
  return (
    <Panel title={title}>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((row, i) => (
            <li key={row.href + i}>
              <a
                className="block py-3 hover:underline"
                href={
                  row.href.startsWith("/")
                    ? "#" + row.href
                    : "#/workspace/owner/" + row.href
                }
              >
                <strong>{row.title}</strong>
                <small className="block">{row.detail}</small>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title={empty} />
      )}
    </Panel>
  );
}
