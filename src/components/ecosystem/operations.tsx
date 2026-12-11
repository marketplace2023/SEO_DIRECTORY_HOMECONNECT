import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import {
  PiArrowLeft,
  PiMagnifyingGlass,
  PiPaperPlaneTilt,
  PiChatCircleDots,
  PiSealCheckFill,
  PiPhone,
  PiPaperclip,
  PiUserCircle,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { useAuth } from "@/auth/auth-provider";
import { allows } from "@/domain/contractor-team";
import { isUnreadMessage } from "@/domain/notifications";
import { isGuestOwner } from "@/domain/guest-quotes";
import { reviewProjectPath } from "@/domain/reputation";
import { normalize, type Language, type Message } from "@/domain/types";
import { navigate, type Route } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MapSurface } from "./map-surface";
import { copy } from "./primitives";
import "./messages.css";

function Avatar({ name, image }: { name: string; image?: string }) {
  return image ? (
    <img className="chat-avatar" src={image} alt="" />
  ) : (
    <span className="chat-avatar" aria-hidden="true">
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join("")}
    </span>
  );
}

export function Messages({
  language,
  route,
}: {
  language: Language;
  route: Route;
}) {
  const { state, role, professionalId, send } = useStore();
  const { user } = useAuth();
  const t = copy(language);
  const contractor = role === "contractor";
  const canSend = user?.emailVerified && (!contractor || allows(user, "crm", true));
  const param = contractor ? "owner" : "professional";
  const requested = route.params.get(param);
  const path = "/workspace/" + role + "/messages";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  useEffect(() => {
    if (requested) {
      setSearch("");
      setFilter("all");
    }
  }, [requested]);
  const projectsFor = (id: string) =>
    state.projects.filter((p) => p.professionalId === id);
  const requestsFor = (id: string) =>
    state.requests.filter(
      (r) =>
        r.professionalId === id ||
        state.proposals.some(
          (q) => q.requestId === r.id && q.professionalId === id,
        ),
    );
  const history = useRef<HTMLDivElement>(null);
  const threads = new Map<string, Message[]>();
  for (const m of state.messages) {
    if (contractor && m.professionalId !== professionalId) continue;
    const id = contractor ? m.ownerId || "demo-owner" : m.professionalId;
    const thread = threads.get(id);
    if (thread) thread.push(m);
    else threads.set(id, [m]);
  }
  const contacts: { id: string; name: string; image?: string }[] = contractor
    ? []
    : state.professionals.map((p) => ({
        id: p.id,
        name: p.name,
        image: p.img,
      }));
  if (contractor) {
    const related = state.requests.filter(
      (r) =>
        r.professionalId === professionalId ||
        state.proposals.some(
          (p) => p.requestId === r.id && p.professionalId === professionalId,
        ),
    );
    const ids = new Set([
      ...threads.keys(),
      ...related.filter((r) => isGuestOwner(r.ownerId)).map((r) => r.ownerId),
    ]);
    if (requested && related.some((r) => r.ownerId === requested))
      ids.add(requested);
    for (const id of ids) {
      const request = related.find((r) => r.ownerId === id);
      const name =
        threads.get(id)?.find((m) => m.ownerName)?.ownerName ||
        request?.guestContact?.name ||
        (id === "demo-owner"
          ? "Carolina Mendoza"
          : t("Cliente", "Customer") + " " + id.slice(0, 6));
      contacts.push({ id, name });
    }
  }
  const latest = (id: string) => threads.get(id)?.at(-1);
  const unread = (id: string) => (threads.get(id) ?? []).filter(
    (message) => isUnreadMessage(message, contractor ? "contractor" : "owner", user?.id),
  );
  contacts.sort((a, b) =>
    (latest(b.id)?.createdAt || "").localeCompare(
      latest(a.id)?.createdAt || "",
    ),
  );
  const groups = [
    ["all", t("Todas", "All")],
    ["projects", t("Proyectos", "Projects")],
    ["requests", t("Solicitudes", "Requests")],
    ["other", t("Otros", "Other")],
  ];
  const groupOf = (id: string) =>
    projectsFor(id).length
      ? "projects"
      : requestsFor(id).length
        ? "requests"
        : "other";
  const inbox = contractor
    ? contacts
    : contacts.filter(
        (c) =>
          threads.has(c.id) ||
          groupOf(c.id) !== "other" ||
          c.id === requested ||
          search.trim(),
      );
  const shown = inbox.filter(
    (c) =>
      (contractor || filter === "all" || groupOf(c.id) === filter) &&
      normalize(c.name).includes(normalize(search)),
  );
  const active = shown.find((c) => c.id === requested) || shown[0];
  const quoteId = route.params.get("quote");
  const quote =
    contractor && active?.id === requested && quoteId
      ? state.proposals.find(
          (proposal) =>
            proposal.id === quoteId &&
            proposal.professionalId === professionalId &&
            proposal.status === "submitted",
        )
      : undefined;
  const quotedRequest =
    quote &&
    state.requests.find(
      (request) =>
        request.id === quote.requestId && request.ownerId === requested,
    );
  const quoteReminder = quotedRequest
    ? t(
        `Hola, te recuerdo que puedes revisar mi cotización para «${quotedRequest.title}» en la sección Presupuestos de Home Connect. Si tienes alguna duda, podemos conversarla aquí.`,
        `Hello, you can review my estimate for “${quotedRequest.title}” in the Estimates section of Home Connect. Let me know if you have any questions.`,
      )
    : "";
  const profile = contractor
    ? undefined
    : state.professionals.find((p) => p.id === active?.id);
  const relatedProject = profile && projectsFor(profile.id)[0];
  const relatedRequests = profile ? requestsFor(profile.id) : [];
  const messages = active ? threads.get(active.id) || [] : [];
  const last = messages.at(-1);
  const unreadKey = active && requested === active.id
    ? JSON.stringify(unread(active.id).slice(0, 250).map(({ id }) => id))
    : "[]";
  useEffect(() => {
    if (unreadKey !== "[]") send({ type: "readMessages", ids: JSON.parse(unreadKey) });
  }, [unreadKey]);
  useEffect(() => {
    if (history.current)
      history.current.scrollTop = history.current.scrollHeight;
  }, [active?.id, last?.id, requested]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(
      new FormData(e.currentTarget).get("message") || "",
    ).trim();
    if (!text || !active || !canSend || sending || (contractor && isGuestOwner(active.id))) return;
    const form = e.currentTarget;
    setSending(true);
    setSendError("");
    send({
      type: "message",
      professionalId: contractor ? professionalId : active.id,
      ownerId: contractor ? active.id : undefined,
      text,
    }, (pending) => void pending.then(() => form.reset()).catch((error: Error) => {
      setSendError(error.message);
    }).finally(() => setSending(false)));
  };
  const time = (at: string) =>
    new Date(at).toLocaleTimeString(language, {
      hour: "2-digit",
      minute: "2-digit",
    });
  return (
    <section
      className={contractor ? "chat-shell" : "chat-shell owner-messages"}
      data-open={Boolean(requested && active?.id === requested)}
      aria-label={t("Mensajería", "Messaging")}
    >
      <aside className="chat-sidebar" aria-label={t("Contactos", "Contacts")}>
        <header>
          <h2>
            {contractor ? (
              t("Conversaciones", "Conversations")
            ) : (
              <>
                <PiChatCircleDots />
                {t("Mensajes", "Messages")}
              </>
            )}
          </h2>
          {!contractor && (
            <p className="om-intro">
              {t(
                "Conversa con tus contratistas y coordina los detalles de cada proyecto.",
                "Talk with your contractors and coordinate each project.",
              )}
            </p>
          )}
          <label className="chat-search">
            <PiMagnifyingGlass aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Buscar contacto", "Search contacts")}
              aria-label={t("Buscar contacto", "Search contacts")}
            />
          </label>
          {!contractor && (
            <div
              className="om-filters"
              role="group"
              aria-label={t("Filtrar conversaciones", "Filter conversations")}
            >
              {groups.map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={filter === id}
                  onClick={() => {
                    setFilter(id);
                    if (requested) navigate(path);
                  }}
                >
                  {label} (
                  {
                    inbox.filter((c) => id === "all" || groupOf(c.id) === id)
                      .length
                  }
                  )
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="chat-contacts">
          {shown.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-current={c.id === active?.id ? "true" : undefined}
              onClick={() =>
                navigate(path, new URLSearchParams({ [param]: c.id }))
              }
            >
              <Avatar name={c.name} image={c.image} />
              <span>
                <strong>{c.name}</strong>
                {unread(c.id).length > 0 && (
                  <small className="chat-unread">
                    {unread(c.id).length} {t("sin leer", "unread")}
                  </small>
                )}
                {!contractor && latest(c.id) && (
                  <time>
                    {new Date(latest(c.id)!.createdAt).toLocaleDateString(
                      language,
                      { month: "short", day: "numeric" },
                    )}{" "}
                    · {time(latest(c.id)!.createdAt)}
                  </time>
                )}
                <small>
                  {latest(c.id)?.text ||
                    t("Iniciar conversación", "Start conversation")}
                </small>
              </span>
            </button>
          ))}
          {!shown.length && (
            <p>
              {search
                ? t("Sin coincidencias", "No matches")
                : t("Aún no hay conversaciones.", "No conversations yet.")}
            </p>
          )}
        </div>
      </aside>
      <div className="chat-pane">
        {active ? (
          <>
            <header className="chat-heading">
              <button
                className="chat-back"
                aria-label={t(
                  "Volver a conversaciones",
                  "Back to conversations",
                )}
                onClick={() => navigate(path)}
              >
                <PiArrowLeft />
              </button>
              <Avatar name={active.name} image={active.image} />
              <div className="om-person">
                <h3>{active.name}</h3>
                {profile?.credentials.some((c) => c.status === "verified") && (
                  <small>
                    <PiSealCheckFill />
                    {t("Credencial verificada", "Verified credential")}
                  </small>
                )}
                {relatedProject ? (
                  <a href={"#/workspace/owner/projects/" + relatedProject.id}>
                    {relatedProject.title}
                  </a>
                ) : (
                  relatedRequests[0] && (
                    <a
                      href={
                        "#/workspace/owner/requests/" + relatedRequests[0].id
                      }
                    >
                      {relatedRequests[0].title}
                    </a>
                  )
                )}
              </div>
              {profile && (
                <div className="om-contact-tools">
                  {profile.phone && (
                    <a
                      aria-label={t("Llamar al contratista", "Call contractor")}
                      title={t("Llamar", "Call")}
                      href={"tel:" + profile.phone.replace(/[^+\d]/g, "")}
                    >
                      <PiPhone />
                    </a>
                  )}
                  <a
                    aria-label={t("Ver perfil", "View profile")}
                    title={t("Ver perfil", "View profile")}
                    href={"#/professionals/" + profile.id}
                  >
                    <PiUserCircle />
                  </a>
                </div>
              )}
            </header>
            <div
              className="chat-history"
              ref={history}
              role="log"
              aria-label={t("Historial de mensajes", "Message history")}
            >
              {messages.map((m, index) => (
                <Fragment key={m.id}>
                  {!contractor &&
                    (!index ||
                      new Date(messages[index - 1].createdAt).toDateString() !==
                        new Date(m.createdAt).toDateString()) && (
                      <span className="om-date">
                        {new Date(m.createdAt).toLocaleDateString(language, {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                    )}
                  <article
                    key={m.id}
                    className="message-bubble"
                    data-outgoing={m.sender === role}
                  >
                    <p>{m.text}</p>
                    {!contractor && m.reviewProjectId && (
                      <a
                        className="text-link"
                        href={"#" + reviewProjectPath(m.reviewProjectId)}
                      >
                        {t(
                          "Abrir proyecto y dejar reseña",
                          "Open project and leave a review",
                        )}
                      </a>
                    )}
                    {!contractor && m.billing && (
                      <a className="text-link" href={"#/workspace/owner/billing?" + new URLSearchParams({ project: m.billing.projectId, invoice: m.billing.invoiceId })}>
                        {t("Ver factura", "View invoice")}
                      </a>
                    )}
                    <time dateTime={m.createdAt}>
                      {contractor &&
                        new Date(m.createdAt).toLocaleDateString(language) +
                          " · "}
                      {time(m.createdAt)}
                    </time>
                  </article>
                </Fragment>
              ))}
              {!messages.length && (
                <p className="chat-empty">
                  {t("Empieza la conversación", "Start the conversation")}
                </p>
              )}
            </div>
            {(!canSend || (contractor && isGuestOwner(active.id))) ? (
              <p className="chat-empty">
                {t(
                  "Conversación disponible para consulta.",
                  "Read-only conversation.",
                )}
              </p>
            ) : (
              <form
                key={active.id + ":" + (quotedRequest ? quoteId : "")}
                className="chat-compose"
                onSubmit={submit}
              >
                {relatedRequests.length > 0 && (
                  <details className="om-docs">
                    <summary
                      title={t(
                        "Documentos de la solicitud",
                        "Request documents",
                      )}
                      aria-label={t(
                        "Documentos de la solicitud",
                        "Request documents",
                      )}
                    >
                      <PiPaperclip />
                    </summary>
                    <div>
                      <strong>
                        {t("Documentos de la solicitud", "Request documents")}
                      </strong>
                      {relatedRequests.map((r) => (
                        <a
                          key={r.id}
                          href={"#/workspace/owner/requests/" + r.id}
                        >
                          {r.title}
                        </a>
                      ))}
                    </div>
                  </details>
                )}
                {sendError && <p role="alert" className="eco-error">{sendError}</p>}
                <Input
                  name="message"
                  defaultValue={quoteReminder}
                  aria-label={t("Mensaje", "Message")}
                  placeholder={t("Escribe tu mensaje…", "Write your message…")}
                  required
                  disabled={sending}
                  maxLength={2000}
                />
                <Button type="submit" disabled={sending} aria-label={t("Enviar", "Send")}>
                  <PiPaperPlaneTilt aria-hidden="true" />
                </Button>
              </form>
            )}
          </>
        ) : (
          <p className="chat-empty">
            {t("Selecciona una conversación", "Select a conversation")}
          </p>
        )}
      </div>
    </section>
  );
}

export function CoveragePanel({ language }: { language: Language }) {
  return <MapSurface language={language} compact />;
}
