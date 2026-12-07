import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import type { Database } from "../database/database";
import type { AuthUser } from "../../src/auth/types";
import type { DemoState } from "../../src/domain/types";
import type { ServerResponse } from "node:http";
import { allowedRequests } from "../../src/domain/store";
import type { Estimate } from "../../src/domain/contractor-estimates";
import { suspendedNow } from "../../src/domain/admin-operations";
import type { Transaction } from "@electric-sql/pglite";
import { credentialFields } from "../../src/domain/credentials";
import type { Credential } from "../../src/domain/credentials";
import { allows } from "../../src/domain/contractor-team";
import { may } from "../security/contractor-access";
import { platformAllows } from "../../src/domain/platform-roles";
import { visibleState } from "../security/visibility";

function contractorFileAccess(user: AuthUser, file: { purpose: string; category?: string }, write = false) {
  if (file.purpose === "credential") return allows(user, "credentials", write);
  if (file.purpose === "portfolio") return allows(user, "profile", write);
  if (file.purpose === "invoice-receipt") return allows(user, "billing", write);
  if (file.purpose === "request" || file.purpose === "reference")
    return !write && may(user, ["leads", "crm", "requests", "proposals", "projects", "valuations"]);
  if (file.purpose !== "project") return false;
  if (file.category === "invoice") return allows(user, "billing", write);
  if (file.category === "progress" || file.category === "valuation") return may(user, ["valuations", "projects"], write);
  return allows(user, "projects", write);
}

type Persist = (state: DemoState, saveRelated?: (tx: Transaction) => Promise<void>) => Promise<void>;
const credentialUpdate = z.discriminatedUnion("action", [
  credentialFields.extend({
    action: z.literal("save"),
    id: z.string().min(1).max(100),
    revision: z.iso.datetime().optional(),
    title: z.string().trim().min(2).max(120),
    reference: z.string().trim().min(1).max(150),
    file: z.object({ name: z.string().trim().min(1).max(120), data: z.string().min(8).max(7_000_000) }).optional(),
  }),
  z.object({ action: z.literal("delete"), id: z.string().min(1).max(100), revision: z.iso.datetime().optional() }),
]);
const documentKind = z.enum([
  "contract",
  "plan",
  "estimate",
  "invoice",
  "progress",
  "valuation",
  "other",
]);
export function fileMime(bytes: Buffer) {
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if (
    bytes.subarray(0, 4).toString() === "RIFF" &&
    bytes.subarray(8, 12).toString() === "WEBP"
  )
    return "image/webp";
  if (bytes.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return "";
}

function evidenceVideoMime(bytes: Buffer) {
  if (
    bytes.length >= 16 &&
    bytes.toString("ascii", 4, 8) === "ftyp" &&
    /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(bytes.toString("ascii", 8, 12))
  )
    return "video/mp4";
  if (
    bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
    bytes.subarray(4, 48).includes(Buffer.from("webm"))
  )
    return "video/webm";
  return "";
}
export class Attachments {
  constructor(
    private db: Database,
    private directory: string,
  ) {}
  private canRead(file: any, user: AuthUser | null, state: DemoState) {
    if (!user) return false;
    if (user.role === "admin") return !user.platformAccess ||
      (file.purpose === "credential" && platformAllows(user.platformAccess, "verifications"));
    if (user.role === "contractor") {
      if (!contractorFileAccess(user, file)) return false;
      if (file.purpose === "credential") return user.professionalId === file.targetId;
      if (user.team && (file.purpose === "reference" || file.purpose === "request"))
        return visibleState(state, user).requests.some((item) => item.id === file.targetId);
    }
    if (file.purpose === "invoice-receipt" && user.role === "contractor")
      return file.professionalId === user.professionalId;
    if (file.purpose === "project" || file.purpose === "invoice-receipt") {
      const project = state.projects.find(
        (entry) => entry.id === file.targetId,
      );
      if (!project) return false;
      return user.role === "contractor"
        ? project.professionalId === user.professionalId
        : user.role === "owner" &&
            state.requests.some(
              (request) =>
                request.id === project.requestId && request.ownerId === user.id,
            );
    }
    if (user.id === file.ownerId) return true;
    return (
      (file.purpose === "request" || file.purpose === "reference") &&
      user.role === "contractor" &&
      (allowedRequests(state, user.professionalId || "").some(
        (r) => r.id === file.targetId,
      ) ||
        state.proposals.some(
          (p) =>
            p.requestId === file.targetId &&
            p.professionalId === user.professionalId,
        ))
    );
  }

  private async manageCredential(
    body: unknown,
    user: AuthUser,
    namespace: string,
    state: DemoState,
    send: (code: number, data: unknown) => void,
    persist: Persist,
  ) {
    const person = state.professionals.find((item) => item.id === user.professionalId);
    if (user.role !== "contractor" || !user.emailVerified || !person) {
      send(403, { error: "Se requiere una cuenta de contratista con correo confirmado." });
      return;
    }
    const parsed = credentialUpdate.safeParse(body);
    if (!parsed.success) {
      send(400, { error: "Revisa los campos del documento y las fechas de vigencia." });
      return;
    }
    const input = parsed.data;
    const previous = person.credentials.find((item) => item.id === input.id);
    if (!previous && (input.action === "delete" || !z.uuid().safeParse(input.id).success)) {
      send(404, { error: "El documento no está disponible." });
      return;
    }
    if (previous?.details?.revision !== input.revision) {
      send(409, { error: "Este documento cambió. Actualiza la vista antes de guardar." });
      return;
    }
    const previousFile = previous?.details?.fileId;
    let result: Credential | undefined;
    let file: { id: string; ownerId: string; targetId: string; purpose: "credential"; name: string; mime: string; size: number; createdAt: string } | undefined;
    let bytes: Buffer | undefined;
    if (input.action === "save") {
      if (
        (!input.expiresOn && input.kind !== "business-registration") ||
        (input.expiresOn && input.issuedOn > input.expiresOn) ||
        (!input.file && !previousFile)
      ) {
        send(400, { error: "Adjunta el documento y revisa sus fechas. Solo el registro empresarial puede ir sin fecha de vencimiento." });
        return;
      }
      const revision = new Date().toISOString();
      if (input.file) {
        bytes = Buffer.from(input.file.data, "base64");
        const mime = fileMime(bytes);
        if (!mime || bytes.length > 5 * 1024 * 1024 || bytes.toString("base64") !== input.file.data) {
          send(400, { error: "Adjunta un PDF, JPEG, PNG o WebP válido de hasta 5 MB." });
          return;
        }
        file = {
          id: randomUUID(), ownerId: user.id, targetId: person.id, purpose: "credential",
          name: input.file.name, mime, size: bytes.length, createdAt: revision,
        };
      }
      result = {
        id: input.id, name: { es: input.title, en: input.title }, reference: input.reference, status: "pending", note: "",
        details: {
          kind: input.kind, issuer: input.issuer, issuedOn: input.issuedOn, expiresOn: input.expiresOn,
          fileId: file?.id ?? previousFile!, revision,
        },
      };
    }
    const removeFile = previousFile && (file || input.action === "delete") ? previousFile : undefined;
    const next: DemoState = {
      ...state,
      audit: [{
        id: randomUUID(), at: new Date().toISOString(), actor: "contractor" as const, actorId: user.id,
        action: input.action === "delete" ? "credentialDelete" : "credential",
        entityId: input.id,
      }, ...state.audit].slice(0, 500),
      professionals: state.professionals.map((item) => item.id === person.id ? {
        ...item, credentials: previous
          ? item.credentials.flatMap((document) => document.id === input.id ? result ? [result] : [] : [document])
          : [...item.credentials, result!],
      } : item),
    };
    const newPath = file && resolve(this.directory, file.id + ".bin");
    try {
      if (newPath && bytes) {
        mkdirSync(this.directory, { recursive: true });
        writeFileSync(newPath, bytes, { flag: "wx" });
      }
      await persist(next, async (tx) => {
        if (removeFile) {
          await tx.query(
            "DELETE FROM ir_attachment WHERE namespace=$1 AND id=$2 AND data->>'purpose'='credential' AND data->>'targetId'=$3",
            [namespace, removeFile, person.id],
          );
        }
        if (file) {
          const count = (await tx.query<{ count: number }>(
            "SELECT count(*)::int AS count FROM ir_attachment WHERE namespace=$1 AND data->>'ownerId'=$2",
            [namespace, user.id],
          )).rows[0].count;
          if (count >= 30) throw Error("Se alcanzó el límite de 30 archivos por cuenta.");
          await tx.query("INSERT INTO ir_attachment(namespace,id,data) VALUES($1,$2,$3)", [namespace, file.id, JSON.stringify(file)]);
        }
      });
    } catch (error) {
      if (newPath) rmSync(newPath, { force: true });
      throw error;
    }
    if (removeFile) rmSync(resolve(this.directory, removeFile + ".bin"), { force: true });
    send(200, { credential: result, file: file && { id: file.id, name: file.name, mime: file.mime }, id: input.id });
  }
  async route(
    path: string,
    method: string,
    query: URLSearchParams,
    body: any,
    res: ServerResponse,
    user: AuthUser | null,
    namespace: string,
    state: DemoState,
    send: (code: number, data: any) => void,
    persist: Persist,
  ) {
    if (!path.startsWith("/api/files") && !path.startsWith("/media/"))
      return false;
    if (method === "GET" && path.startsWith("/media/")) {
      const id = path.slice("/media/".length);
      if (!/^[\da-f-]{36}$/.test(id)) {
        send(404, { error: "Archivo no disponible." });
        return true;
      }
      const row = (
        await this.db.sql.query<{ data: any }>(
          "SELECT data FROM ir_attachment WHERE namespace=$1 AND id=$2",
          [namespace, id],
        )
      ).rows[0]?.data;
      const publicImage =
        row?.purpose === "portfolio" &&
        row.mime.startsWith("image/") &&
        state.professionals.some(
          (p) => p.id === row.targetId && p.publication === "published" && !suspendedNow(p.suspension),
        );
      if (!row || (!publicImage && !this.canRead(row, user, state))) {
        send(404, { error: "Archivo no disponible." });
        return true;
      }
      const bytes = readFileSync(resolve(this.directory, id + ".bin"));
      res.writeHead(200, {
        "Content-Type": row.mime,
        "Content-Length": bytes.length,
        "Content-Disposition": `${publicImage ? "inline" : "attachment"}; filename="download.${row.mime === "application/pdf" ? "pdf" : row.mime.split("/")[1]}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "Cache-Control": publicImage
          ? "public, max-age=300"
          : "private, no-store",
      });
      res.end(bytes);
      return true;
    }
    if (!user) {
      send(401, { error: "Inicia sesión." });
      return true;
    }
    if (method === "POST" && path === "/api/files/credentials") {
      await this.manageCredential(body, user, namespace, state, send, persist);
      return true;
    }
    if (method === "GET" && path === "/api/files") {
      const target = query.get("target") || "";
      const billing = query.get("billing") === "1";
      if (billing && (user.role !== "contractor" || !user.professionalId)) {
        send(403, { error: "Acceso de facturación requerido." });
        return true;
      }
      const files = (
        await this.db.sql.query<{ data: any }>(
          billing
            ? "SELECT data FROM ir_attachment WHERE namespace=$1 AND data->>'purpose'='invoice-receipt' AND data->>'professionalId'=$2"
            : "SELECT data FROM ir_attachment WHERE namespace=$1 AND data->>'targetId'=$2",
          [namespace, billing ? user.professionalId! : target],
        )
      ).rows
        .map((r) => r.data)
        .filter((file) => this.canRead(file, user, state));
      send(200, { files: files.map(({ ownerId, ...file }) => file) });
      return true;
    }
    if (method === "POST" && path === "/api/files/manage") {
      const input = z
        .discriminatedUnion("action", [
          z.object({
            action: z.literal("edit"),
            id: z.uuid(),
            name: z.string().trim().min(1).max(120),
            category: documentKind,
          }),
          z.object({ action: z.literal("delete"), id: z.uuid() }),
        ])
        .parse(body);
      if (user.role !== "owner" && user.role !== "contractor") {
        send(403, {
          error: "Esta cuenta no puede gestionar estos documentos.",
        });
        return true;
      }
      if (user.role === "contractor" && user.team) {
        const file = (await this.db.sql.query<{ data: { purpose: string; category?: string } }>(
          "SELECT data FROM ir_attachment WHERE namespace=$1 AND id=$2 AND data->>'purpose'='project'",
          [namespace, input.id],
        )).rows[0]?.data;
        if (!file || !contractorFileAccess(user, file, true) ||
          (input.action === "edit" && !contractorFileAccess(user, { ...file, category: input.category }, true))) {
          send(404, { error: "Documento no disponible." });
          return true;
        }
      }
      const args = [namespace, input.id, user.role === "owner" ? user.id : user.professionalId ?? ""];
      const predicate =
        "namespace=$1 AND id=$2 AND " +
        (user.role === "owner"
          ? "data->>'ownerId'=$3 AND data->>'purpose' IN ('request','reference')"
          : "data->>'purpose'='project' AND data->>'targetId' IN (SELECT id FROM project_project WHERE namespace=$1 AND data->>'professionalId'=$3)");
      const result =
        input.action === "edit"
          ? await this.db.sql.query(
              "UPDATE ir_attachment SET data=data || $" +
                (args.length + 1) +
                "::jsonb WHERE " +
                predicate +
                " RETURNING id",
              [
                ...args,
                JSON.stringify({ name: input.name, category: input.category }),
              ],
            )
          : await this.db.sql.query(
              "DELETE FROM ir_attachment WHERE " + predicate + " RETURNING id",
              args,
            );
      if (!result.rows.length) {
        send(404, { error: "Documento no disponible." });
        return true;
      }
      if (input.action === "delete")
        rmSync(resolve(this.directory, input.id + ".bin"), { force: true });
      send(200, { ok: true });
      return true;
    }
    if (method === "POST" && path === "/api/files") {
      if (!user.emailVerified) {
        send(403, { error: "Confirma tu correo antes de cargar archivos." });
        return true;
      }
      const input = z
        .object({
          name: z.string().trim().min(1).max(120),
          data: z.string().min(8).max(7000000),
          purpose: z.enum([
            "credential",
            "portfolio",
            "request",
            "reference",
            "project",
            "invoice-receipt",
          ]),
          targetId: z.string().max(100),
          publicConsent: z.boolean().optional(),
          category: documentKind.optional(),
          updateId: z.uuid().optional(),
          portfolioKind: z.enum(["work", "photo"]).optional(),
          billing: z.object({
            estimateId: z.uuid(), invoiceId: z.uuid(),
            reference: z.string().trim().min(1).max(200),
            source: z.enum(["external", "stripe"]),
          }).optional(),
        })
        .parse(body);
      if (user.role === "contractor" && !contractorFileAccess(user, input, true)) {
        send(403, { error: "Tu rol no permite cargar este archivo." });
        return true;
      }
      if (
        input.purpose === "request" || input.purpose === "reference"
          ? user.role !== "owner" ||
            !state.requests.some(
              (r) => r.id === input.targetId && r.ownerId === user.id,
            )
          : user.role !== "contractor" ||
            (input.purpose === "project"
              ? !state.projects.some(
                  (project) =>
                    project.id === input.targetId &&
                    project.professionalId === user.professionalId,
                )
              : input.purpose !== "invoice-receipt" && user.professionalId !== input.targetId)
      ) {
        send(403, {
          error: "Solo puedes subir archivos a tus propios recursos.",
        });
        return true;
      }
      let billingFields: { estimateId: string; invoiceId: string; paymentReference: string; paymentSource: string; professionalId: string } | undefined;
      if (input.purpose === "invoice-receipt") {
        const bill = input.billing;
        const estimate = bill && user.professionalId && (await this.db.sql.query<{ data: Estimate }>(
          "SELECT data FROM contractor_estimate WHERE namespace=$1 AND professional_id=$2 AND id=$3",
          [namespace, user.professionalId, bill.estimateId],
        )).rows[0]?.data;
        const invoice = estimate && estimate.invoices?.find((entry) => entry.id === bill?.invoiceId);
        const project = state.projects.find((entry) => entry.id === input.targetId && entry.professionalId === user.professionalId && entry.requestId === (estimate && estimate.requestId));
        if (!bill || !user.professionalId || !estimate || !invoice ||
          !invoice.payments.some((payment) => payment.reference === bill.reference && payment.source === bill.source) ||
          (estimate.requestId ? !project || !state.proposals.some((proposal) => proposal.id === project.proposalId && proposal.contractorEstimateId === estimate.id && proposal.status === "accepted")
            : input.targetId !== estimate.id)) {
          send(404, { error: "Selecciona un pago registrado en una factura propia." });
          return true;
        }
        billingFields = { estimateId: estimate.id, invoiceId: invoice.id, paymentReference: bill.reference, paymentSource: bill.source, professionalId: user.professionalId };
      }
      const evidence =
        input.purpose === "project" &&
        input.category === "progress" &&
        Boolean(input.updateId);
      if (
        input.updateId &&
        (!evidence ||
          !state.projects.some(
            (project) =>
              project.id === input.targetId &&
              project.professionalId === user.professionalId &&
              project.updates?.some((update) => update.id === input.updateId),
          ))
      ) {
        send(404, { error: "Avance del proyecto no disponible." });
        return true;
      }
      const bytes = Buffer.from(input.data, "base64"),
        mime = fileMime(bytes) || (evidence ? evidenceVideoMime(bytes) : "");
      if (
        bytes.length > 5 * 1024 * 1024 ||
        !mime ||
        bytes.toString("base64") !== input.data
      ) {
        send(400, {
          error: evidence
            ? "Adjunta JPEG, PNG, WebP, PDF, MP4 o WebM de hasta 5 MB."
            : "Solo se admiten JPEG, PNG, WebP y PDF válidos de hasta 5 MB.",
        });
        return true;
      }
      if (
        input.purpose === "portfolio" &&
        (mime === "application/pdf" || !input.publicConsent)
      ) {
        send(400, {
          error:
            "El portafolio requiere una imagen y autorización expresa de publicación.",
        });
        return true;
      }
      if (input.purpose === "reference") {
        if (!mime.startsWith("image/")) {
          send(400, { error: "Selecciona una imagen JPEG, PNG o WebP." });
          return true;
        }
        const result = await this.db.sql.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM ir_attachment WHERE namespace=$1 AND data->>'targetId'=$2 AND data->>'purpose'='reference'",
          [namespace, input.targetId],
        );
        if (result.rows[0].count >= 2) {
          send(409, {
            error: "Esta solicitud ya tiene dos imágenes de referencia.",
          });
          return true;
        }
      }
      const id = randomUUID(),
        file = {
          id,
          ownerId: user.id,
          targetId: input.targetId,
          purpose: input.purpose,
          name: input.name,
          ...(input.category &&
          (input.purpose === "request" || input.purpose === "project")
            ? { category: input.category }
            : {}),
          mime,
          ...(evidence ? { updateId: input.updateId } : {}),
          ...(billingFields ? { ...billingFields, category: "invoice" } : {}),
          size: bytes.length,
          createdAt: new Date().toISOString(),
        };
      const count = (
        await this.db.sql.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM ir_attachment WHERE namespace=$1 AND data->>'ownerId'=$2",
          [namespace, user.id],
        )
      ).rows[0].count;
      if (count >= 30) {
        send(429, {
          error:
            "Se alcanzó el límite del piloto de 30 archivos por cuenta. Contacta con soporte.",
        });
        return true;
      }
      mkdirSync(this.directory, { recursive: true });
      const target = resolve(this.directory, id + ".bin");
      writeFileSync(target + ".tmp", bytes);
      renameSync(target + ".tmp", target);
      await this.db.sql.query(
        "INSERT INTO ir_attachment(namespace,id,data) VALUES($1,$2,$3)",
        [namespace, id, JSON.stringify(file)],
      );
      if (input.purpose === "portfolio") {
        const next = structuredClone(state),
          person = next.professionals.find((p) => p.id === input.targetId)!;
        const api = process.env.SERVINEXO_API_ORIGIN || "http://127.0.0.1:5190";
        person.portfolio.push({
          id,
          title: { es: input.name, en: input.name },
          image: `${api}/media/${id}?session=${encodeURIComponent(namespace)}`,
          kind: input.portfolioKind,
        });
        await persist(next);
      }
      send(201, {
        ok: true,
        id,
        ...(billingFields ? { file: { id, name: file.name, mime, size: file.size, createdAt: file.createdAt, ...billingFields } } : {}),
        ...(evidence
          ? { file: { id, name: file.name, mime, updateId: input.updateId } }
          : {}),
      });
      return true;
    }
    send(404, { error: "Operación de archivos no disponible." });
    return true;
  }
}
