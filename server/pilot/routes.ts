import {
  currentSupportTopic,
  supportGreeting,
  supportTopics,
} from "../../src/data/support-topics";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database } from "../database/database";
import type { AuthUser } from "../../src/auth/types";
import { normalize, type DemoState } from "../../src/domain/types";
import { matchesTerritory, resolveTerritory } from "../../src/domain/coverage-network";
import { readSetting, writeSetting } from "../seo/routes";
import {
  reviewScores,
  type ContractorReview,
  type ModeratedReview,
} from "../../src/domain/reputation";
import { isGuestOwner } from "../../src/domain/guest-quotes";
import { safeUrl } from "../local-seo/management";
import { supportAdmin, supportPolicy, topicArea } from "./support-admin";
import { supportAreas } from "../../src/domain/support";
import { credentialDate, credentialIsVerified, credentialValidity, type PublicCredentialPreview } from "../../src/domain/credentials";
import { isMarketplaceProfessional } from "../../src/domain/us-area";
import { sampleId } from "../database/sample-scenario";
const score = z.number().int().min(1).max(5);
const reviewInput = z.object({
  rating: score,
  text: z.string().trim().min(20).max(2000),
  aspects: reviewScores.optional(),
});
function managedReview(row: ContractorReview): ContractorReview {
  return {
    id: row.id,
    projectId: row.projectId,
    rating: row.rating,
    text: row.text,
    createdAt: row.createdAt,
    reply: row.reply,
    featured: Boolean(row.featured),
    repliedAt: row.repliedAt,
    replyUpdatedAt: row.replyUpdatedAt,
    verifiedInteraction: Boolean(row.projectId),
    aspects: row.aspects,
    replyHistory: row.replyHistory,
  };
}

const sampleReview = (row: { id: string; sample?: boolean }) =>
  row.sample === true || row.id === sampleId(93);

export async function pilotRoutes(
  path: string,
  method: string,
  query: URLSearchParams,
  body: any,
  db: Database,
  user: AuthUser | null,
  namespace: string,
  state: DemoState,
  send: (code: number, data: any) => void,
  ownerName: (id: string) => string | undefined,
) {
  if (
    ![
      "/api/reviews",
      "/api/public/review-activity",
      "/api/public/profile-trust",
      "/api/reviews/mine",
      "/api/reviews/manage",
      "/api/reviews/moderate",
      "/api/reviews/reply",
      "/api/projects/confirm",
      "/api/support",
      "/api/support/update",
      "/api/support/feedback",
      "/api/support/admin",
      "/api/support/create",
      "/api/support/triage",
      "/api/support/policy",
    ].includes(path)
  )
    return false;
  if (method === "GET" && path === "/api/public/review-activity") {
    const scope = query.get("scope");
    const location = (query.get("location") || "Gwinnett, GA").trim();
    const place = resolveTerritory(location, state.territory);
    const locationName = normalize(location.split(",")[0].trim());
    const favorites = new Set(
      user?.role !== "owner" && user?.role !== "contractor" ? [] :
        user.id === "demo-owner" ? state.favorites :
          state.favoritesByOwner?.[user.id] ?? [],
    );
    const ids = state.professionals.filter((person) => {
      if (person.publication !== "published" || !isMarketplaceProfessional(person))
        return false;
      if (scope === "favorites") return favorites.has(person.id);
      if (scope !== "nearby") return true;
      if (place.blocked) return false;
      return place.area
        ? matchesTerritory(person, place.area, state.territory)
        : [person.city, ...person.coverage].some((city) => normalize(city) === locationName);
    }).map(({ id }) => id);
    if (!ids.length) {
      send(200, { reviews: [] });
      return true;
    }
    const showSamples = process.env.NODE_ENV !== "production" && namespace === "default";
    const { rows } = await db.sql.query<{ data: ModeratedReview & { sample?: boolean } }>(
      `SELECT data FROM rating_rating WHERE namespace=$1
        AND data->>'status'='published' AND data->>'professionalId'=ANY($2::text[])
        AND ($3::boolean OR (data->>'sample' IS DISTINCT FROM 'true' AND data->>'id' IS DISTINCT FROM $4))
        ORDER BY data->>'createdAt' DESC, data->>'id' DESC LIMIT 12`,
      [namespace, ids, showSamples, sampleId(93)],
    );
    send(200, {
      reviews: rows.map(({ data }) => ({
        id: data.id,
        professionalId: data.professionalId,
        authorName: ownerName(data.ownerId)?.trim(),
        rating: data.rating,
        text: data.text,
        createdAt: data.createdAt,
        sample: sampleReview(data),
        verifiedInteraction: Boolean(data.projectId) && !sampleReview(data),
      })),
    });
    return true;
  }
  if (method === "GET" && path === "/api/public/profile-trust") {
    const person = state.professionals.find((row) => row.id === query.get("professional") && row.publication === "published" && isMarketplaceProfessional(row));
    if (!person) {
      send(404, { error: "Ficha pública no disponible." });
      return true;
    }
    const demo = process.env.NODE_ENV !== "production" && namespace === "default";
    const sample = (row: (typeof person.credentials)[number]) =>
      row.id.startsWith("sample-") || (!row.details && !person.id.startsWith("pro-"));
    const today = credentialDate();
    const credentials: PublicCredentialPreview[] = person.credentials
      .filter((row) => (!sample(row) || demo) && credentialIsVerified(row, today))
      .map((row) => ({
        id: row.id, name: row.name, status: row.status, kind: row.details?.kind,
        validity: row.details && credentialValidity(row, today).status, sample: sample(row),
      }));
    send(200, { credentials });
    return true;
  }
  if (method === "GET" && path === "/api/reviews") {
    const admin = user?.role === "admin" && query.get("moderation") === "1";
    const showSamples = process.env.NODE_ENV !== "production" && namespace === "default";
    const rows = (
      await db.sql.query<{ data: any }>(
        `SELECT data FROM rating_rating WHERE namespace=$1 ${admin ? "" : "AND data->>'status'='published'"} ORDER BY data->>'createdAt' DESC`,
        [namespace],
      )
    ).rows
      .map((r) => r.data)
      .filter((r) => (showSamples || !sampleReview(r)) && (admin || r.professionalId === query.get("professional")))
      .sort((a, b) =>
        admin ? 0 : Number(Boolean(b.featured)) - Number(Boolean(a.featured)),
      );
    send(200, {
      reviews: rows.map((r) =>
        admin
          ? r
          : {
              id: r.id,
              authorName: typeof r.ownerId === "string" ? ownerName(r.ownerId)?.trim() || undefined : undefined,
              professionalId: r.professionalId,
              rating: r.rating,
              text: r.text,
              reply: r.reply,
              featured: Boolean(r.featured),
              createdAt: r.createdAt,
              sample: sampleReview(r),
              verifiedInteraction: Boolean(r.projectId) && !sampleReview(r),
              ...(user?.role === "contractor" &&
              user.professionalId === r.professionalId
                ? { projectId: r.projectId, aspects: r.aspects }
                : {}),
            },
      ),
    });
    return true;
  }
  if (!user) {
    send(401, { error: "Inicia sesión para continuar." });
    return true;
  }
  if (method === "GET" && path === "/api/reviews/manage") {
    if (user.role !== "contractor" || !user.professionalId) {
      send(403, { error: "Esta vista pertenece al contratista reseñado." });
      return true;
    }
    const saved = await db.sql.query<{
      data: ContractorReview & { status: string };
    }>(
      "SELECT data FROM rating_rating WHERE namespace=$1 AND data->>'professionalId'=$2 ORDER BY data->>'createdAt' DESC",
      [namespace, user.professionalId],
    );
    const reviewed = new Set(saved.rows.map(({ data }) => data.projectId));
    const invitations = state.projects.flatMap((project) => {
      if (
        project.professionalId !== user.professionalId ||
        project.status !== "completed" ||
        reviewed.has(project.id)
      )
        return [];
      const request = state.requests.find(
        (entry) => entry.id === project.requestId,
      );
      if (!request || isGuestOwner(request.ownerId)) return [];
      const sent = state.messages.find(
        (message) =>
          message.reviewProjectId === project.id &&
          message.ownerId === request.ownerId,
      );
      return [
        {
          projectId: project.id,
          title: project.title,
          sentAt: sent?.createdAt,
        },
      ];
    });
    send(200, {
      reviews: saved.rows.flatMap(({ data }) =>
        data.status === "published" ? [managedReview(data)] : [],
      ),
      invitations,
    });
    return true;
  }
  if (path === "/api/reviews/mine") {
    if (user.role !== "owner") {
      send(403, { error: "Solo el propietario puede gestionar sus reseñas." });
      return true;
    }
    if (method === "GET") {
      const rows = await db.sql.query<{ data: any }>(
        "SELECT data-'replyHistory' AS data FROM rating_rating WHERE namespace=$1 AND data->>'ownerId'=$2 ORDER BY data->>'createdAt' DESC",
        [namespace, user.id],
      );
      send(200, { reviews: rows.rows.map((r) => r.data) });
      return true;
    }
    if (method === "POST") {
      const input = z
        .discriminatedUnion("action", [
          reviewInput.extend({ action: z.literal("edit"), id: z.uuid() }),
          z.object({ action: z.literal("delete"), id: z.uuid() }),
        ])
        .parse(body);
      const where =
        " WHERE namespace=$1 AND id=$2 AND data->>'ownerId'=$3 RETURNING id";
      const args = [namespace, input.id, user.id];
      if (input.action === "edit" && !user.emailVerified) {
        send(403, { error: "Confirma tu correo antes de editar." });
        return true;
      }
      const result =
        input.action === "delete"
          ? await db.sql.query("DELETE FROM rating_rating" + where, args)
          : await db.sql.query(
              "UPDATE rating_rating SET data=(data - 'aspects' - 'moderationNote' - 'moderatedAt' - 'featured') || $4::jsonb" +
                where,
              [
                ...args,
                JSON.stringify({
                  ...reviewInput.parse(input),
                  status: "pending",
                  updatedAt: new Date().toISOString(),
                }),
              ],
            );
      send(
        result.rows.length ? 200 : 404,
        result.rows.length ? { ok: true } : { error: "Reseña no disponible." },
      );
      return true;
    }
  }
  if (["/api/support/admin", "/api/support/create", "/api/support/triage", "/api/support/policy"].includes(path)) {
    await supportAdmin(path, method, body, db, user, namespace, send);
    return true;
  }
  if (method === "GET" && path === "/api/support") {
    const rows = (
      await db.sql.query<{ data: any }>(
        "SELECT data || jsonb_build_object('number', 'HC-' || ticket_number::text) AS data FROM support_ticket WHERE namespace=$1 ORDER BY data->>'createdAt' DESC",
        [namespace],
      )
    ).rows
      .map((r) => r.data)
      .filter((r) =>
        user.role === "admin"
          ? r.number && ["open", "reviewing", "resolved"].includes(r.status)
          : r.userId === user.id,
      );
    send(200, { tickets: rows.map(({ id, userId, number, subject, message, status, topicId, lastQuestion, createdAt, updatedAt, response, history }) =>
      ({ id, userId, number, subject, message, status, topicId, lastQuestion, createdAt, updatedAt, response, history })) });
    return true;
  }
  if (method !== "POST") {
    send(404, { error: "Operación no disponible." });
    return true;
  }
  if (path === "/api/projects/confirm") {
    const { projectId } = z.object({ projectId: z.string() }).parse(body),
      project = state.projects.find((p) => p.id === projectId);
    if (
      user.role !== "owner" ||
      !project ||
      project.status !== "completed" ||
      !state.requests.some(
        (r) => r.id === project.requestId && r.ownerId === user.id,
      )
    ) {
      send(403, {
        error:
          "Solo el cliente puede confirmar la entrega de su proyecto completado.",
      });
      return true;
    }
    await writeSetting(db, namespace, "project:confirmation:" + projectId, {
      ownerId: user.id,
      at: new Date().toISOString(),
    });
    send(200, { ok: true });
    return true;
  }
  if (path === "/api/reviews") {
    const input = reviewInput.extend({ projectId: z.string() }).parse(body),
      project = state.projects.find((p) => p.id === input.projectId),
      confirmation = await readSetting<any>(
        db,
        namespace,
        "project:confirmation:" + input.projectId,
        null,
      );
    if (
      user.role !== "owner" ||
      !user.emailVerified ||
      !project ||
      project.status !== "completed" ||
      confirmation?.ownerId !== user.id ||
      !state.requests.some(
        (r) => r.id === project.requestId && r.ownerId === user.id,
      )
    ) {
      send(403, {
        error:
          "Confirma tu email y la entrega de tu proyecto antes de reseñar.",
      });
      return true;
    }
    const existing = await db.sql.query(
      "SELECT id FROM rating_rating WHERE namespace=$1 AND data->>'projectId'=$2",
      [namespace, input.projectId],
    );
    if (existing.rows.length) {
      send(409, { error: "Este proyecto ya tiene una reseña." });
      return true;
    }
    const id = randomUUID();
    await db.sql.query(
      "INSERT INTO rating_rating(namespace,id,data) VALUES($1,$2,$3)",
      [
        namespace,
        id,
        JSON.stringify({
          ...input,
          id,
          ownerId: user.id,
          professionalId: project.professionalId,
          status: "pending",
          createdAt: new Date().toISOString(),
        }),
      ],
    );
    send(201, { ok: true });
    return true;
  }
  if (path === "/api/reviews/moderate" || path === "/api/reviews/reply") {
    const id = z.string().parse(body?.id),
      row = (
        await db.sql.query<{ data: any }>(
          "SELECT data FROM rating_rating WHERE namespace=$1 AND id=$2",
          [namespace, id],
        )
      ).rows[0]?.data;
    if (!row) {
      send(404, { error: "Reseña no disponible." });
      return true;
    }
    if (path.endsWith("moderate")) {
      if (user.role !== "admin") {
        send(403, { error: "Solo administración puede moderar." });
        return true;
      }
      row.status = z.enum(["published", "rejected"]).parse(body.status);
      if (row.status === "rejected") {
        const permitted = z.enum(["abuse","spam","privacy","unrelated","fraud"]).safeParse(body.reason);
        if (!permitted.success) {
          send(400, {error:"Selecciona una infracción de contenido para ocultar la reseña."});
          return true;
        }
        row.moderationReason = permitted.data;
      } else delete row.moderationReason;
      row.moderationNote = z.string().trim().min(5).max(1000).parse(body.note);
      row.moderatedAt = new Date().toISOString();
      row.moderatedBy = user.id;
      const evidenceUrl = safeUrl.optional().parse(body.evidenceUrl);
      row.moderationHistory = [{
        status: row.status,
        note: row.moderationNote,
        reason: row.moderationReason,
        evidenceUrl,
        actor: user.name,
        at: row.moderatedAt,
      }, ...(row.moderationHistory ?? [])];
    } else {
      if (
        user.role !== "contractor" ||
        user.professionalId !== row.professionalId ||
        row.status !== "published"
      ) {
        send(403, { error: "Solo el negocio reseñado puede responder." });
        return true;
      }
      const input = z
        .discriminatedUnion("action", [
          z.object({
            action: z.literal("reply"),
            reply: z.string().trim().min(5).max(1500),
          }),
          z.object({ action: z.literal("delete") }),
          z.object({ action: z.literal("feature"), featured: z.boolean() }),
        ])
        .parse({ ...body, action: body?.action ?? "reply" });
      const now = new Date().toISOString();
      if (input.action === "feature") {
        row.featured = input.featured;
      } else {
        if (input.action === "delete" && !row.reply) {
          send(409, { error: "No hay una respuesta para eliminar." });
          return true;
        }
        row.replyHistory = [
          {
            action: input.action,
            at: now,
            text: input.action === "delete" ? row.reply : input.reply,
          },
          ...(row.replyHistory ?? []),
        ].slice(0, 30);
        if (input.action === "delete") delete row.reply;
        else {
          if (!row.reply && !row.repliedAt) row.repliedAt = now;
          row.reply = input.reply;
        }
        row.replyUpdatedAt = now;
      }
    }
    await db.sql.query(
      "UPDATE rating_rating SET data=$3 WHERE namespace=$1 AND id=$2",
      [namespace, id, JSON.stringify(row)],
    );
    send(200, {
      ok: true,
      ...(path.endsWith("reply") ? { review: managedReview(row) } : {}),
    });
    return true;
  }
  if (path === "/api/support") {
    const input = z
        .object({
          subject: z.string().trim().min(1).max(150),
          message: z.string().trim().min(1).max(3000),
        })
        .parse(body),
      id = randomUUID();
    const createdAt = new Date().toISOString();
    const ticket = {
      ...input,
      id,
      userId: user.id,
      status: "choosing",
      createdAt,
      history: [
        {
          author: "automatic",
          text: supportGreeting,
          at: createdAt,
        },
      ],
    };
    await db.sql.query(
      "INSERT INTO support_ticket(namespace,id,data) VALUES($1,$2,$3)",
      [namespace, id, JSON.stringify(ticket)],
    );
    send(201, { ok: true, id });
    return true;
  }
  if (path === "/api/support/feedback") {
    const input = z
      .object({
        id: z.string(),
        choice: z.enum([
          "resolved",
          "agent",
          "topic",
          "question",
          "menu",
          "message",
        ]),
        topic: z.string().optional(),
        question: z.string().optional(),
        detail: z.string().trim().max(2000).optional(),
      })
      .parse(body);
    if (input.choice === "agent") {
      const policy = await supportPolicy(db, namespace);
      const result = await db.sql.transaction(async (tx) => {
        const params = [namespace, input.id, user.id];
        const ticket = (
          await tx.query<{ data: any; number: string | null }>(
            "SELECT data, 'HC-' || ticket_number AS number FROM support_ticket WHERE namespace=$1 AND id=$2 AND data->>'userId'=$3 FOR UPDATE",
            params,
          )
        ).rows[0];
        if (!ticket)
          return { status: 404, body: { error: "Consulta no disponible." } };
        if (ticket.data.status !== "suggested") {
          if (
            ticket.number &&
            ["open", "reviewing", "resolved"].includes(ticket.data.status)
          )
            return { status: 200, body: { ok: true, number: ticket.number } };
          return {
            status: 409,
            body: { error: "Esta opción ya no está disponible." },
          };
        }
        const assigned = await tx.query<{ number: string }>(
          "UPDATE support_ticket SET ticket_number=COALESCE(ticket_number,nextval(pg_get_serial_sequence('support_ticket','ticket_number'))) WHERE namespace=$1 AND id=$2 RETURNING 'HC-' || ticket_number AS number",
          params.slice(0, 2),
        );
        const number = assigned.rows[0].number;
        const at = new Date().toISOString();
        const row = ticket.data;
        row.history ??= [];
        row.history.push(
          {
            author: "customer",
            text:
              "Solicité atención de un agente." +
              (input.detail ? " " + input.detail : ""),
            at,
          },
          {
            author: "automatic",
            text: `Tu número de ticket es ${number}. Tu consulta está en espera de un agente de HOME CONNECT. Recibirás su respuesta en este chat.`,
            at,
          },
        );
        row.status = "open";
        row.openedAt = at;
        row.priority = "medium";
        row.type = "question";
        row.area = topicArea(row.topicId);
        row.targets = policy.targets.medium;
        if (policy.automatic) row.queue = row.area;
        row.log = [{ at, actor: "Sistema", text: policy.automatic
          ? "Derivación a atención humana. Asignación automática a " + supportAreas[topicArea(row.topicId)] + "."
          : "Derivación a atención humana sin asignar." }];
        row.updatedAt = at;
        await tx.query(
          "UPDATE support_ticket SET data=$3 WHERE namespace=$1 AND id=$2",
          [namespace, input.id, JSON.stringify(row)],
        );
        return { status: 200, body: { ok: true, number } };
      });
      send(result.status, result.body);
      return true;
    }
    const row = (
      await db.sql.query<{ data: any }>(
        "SELECT data FROM support_ticket WHERE namespace=$1 AND id=$2 AND data->>'userId'=$3",
        [namespace, input.id, user.id],
      )
    ).rows[0]?.data;
    if (!row) {
      send(404, { error: "Ticket no disponible." });
      return true;
    }
    const at = new Date().toISOString();
    if (input.choice === "topic" && row.status === "choosing") {
      const topic = supportTopics.find((t) => t.id === input.topic);
      if (!topic) {
        send(400, { error: "Selecciona un motivo válido." });
        return true;
      }
      row.history.push(
        { author: "customer", text: topic.label, at },
        { author: "automatic", text: topic.answer, at },
      );
      row.status = "suggested";
      row.topicId = topic.id;
      delete row.lastQuestion;
    } else if (input.choice === "question" && row.status === "suggested") {
      const topic = currentSupportTopic(row);
      const question = topic?.questions.find(
        (item) => item.id === input.question,
      );
      if (!topic || topic.id !== input.topic || !question) {
        send(400, { error: "Selecciona una pregunta del tema actual." });
        return true;
      }
      row.history.push(
        { author: "customer", text: question.label, at },
        { author: "automatic", text: question.answer, at },
      );
      row.lastQuestion = question.id;
    } else if (input.choice === "menu" && row.status === "suggested") {
      row.history ??= [];
      row.history.push(
        { author: "customer", text: "Consultar otro tema", at },
        { author: "automatic", text: supportGreeting, at },
      );
      row.status = "choosing";
      delete row.topicId;
      delete row.lastQuestion;
    } else if (
      input.choice === "message" &&
      ["open", "reviewing"].includes(row.status) &&
      input.detail
    ) {
      row.history ??= row.response
        ? [
            {
              author: "agent",
              text: row.response,
              at: row.updatedAt || row.createdAt,
            },
          ]
        : [];
      row.history.push({ author: "customer", text: input.detail, at });
    } else if (row.status === "suggested" && input.choice === "resolved") {
      row.status = "resolved";
      row.history.push({
        author: "customer",
        text: "La respuesta resolvió mi consulta.",
        at,
      });
    } else {
      send(409, { error: "Esta opción ya no está disponible." });
      return true;
    }
    row.updatedAt = at;
    await db.sql.query(
      "UPDATE support_ticket SET data=$3 WHERE namespace=$1 AND id=$2",
      [namespace, input.id, JSON.stringify(row)],
    );
    send(200, { ok: true });
    return true;
  }
  if (path === "/api/support/update") {
    if (user.role !== "admin") {
      send(403, { error: "Solo administración puede gestionar incidencias." });
      return true;
    }
    const input = z
        .object({
          id: z.string(),
          status: z.enum(["open", "reviewing", "resolved"]),
          response: z.string().trim().min(5).max(2000),
        })
        .parse(body),
      row = (
        await db.sql.query<{ data: any }>(
          "SELECT data FROM support_ticket WHERE namespace=$1 AND id=$2 AND ticket_number IS NOT NULL AND data->>'status' IN ('open','reviewing','resolved')",
          [namespace, input.id],
        )
      ).rows[0]?.data;
    if (!row) {
      send(404, { error: "Incidencia no disponible." });
      return true;
    }
    const at = new Date().toISOString();
    await db.sql.query(
      "UPDATE support_ticket SET data=$3 WHERE namespace=$1 AND id=$2",
      [
        namespace,
        input.id,
        JSON.stringify({
          ...row,
          status: input.status,
          history: [
            ...(row.history ??
              (row.response
                ? [
                    {
                      author: "agent",
                      text: row.response,
                      at: row.updatedAt || row.createdAt,
                    },
                  ]
                : [])),
            {
              author: "agent",
              text: input.response,
              at,
            },
          ],
          response: input.response,
          updatedAt: at,
          firstResponseAt: row.firstResponseAt ?? row.history?.find((entry: { author: string }) => entry.author === "agent")?.at ?? (row.response ? row.updatedAt || row.createdAt : at),
          resolvedAt: input.status === "resolved" ? row.resolvedAt ?? (row.status === "resolved" ? undefined : at) : undefined,
          log: [...(row.log ?? []), { at, actor: user.name, text: "Respuesta enviada al chat. Estado: " + input.status }],
          assignee: user.id,
        }),
      ],
    );
    send(200, { ok: true });
    return true;
  }
  return false;
}
