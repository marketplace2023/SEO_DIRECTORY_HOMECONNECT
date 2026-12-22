import { randomBytes, createHash, randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import type { Database, StoredAccount } from "../database/database";
import type { Transaction } from "@electric-sql/pglite";
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const html = (value: string) => value.replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
);
export class EmailService {
  constructor(private db: Database) {}
  get local() {
    return !process.env.SMTP_HOST && process.env.NODE_ENV !== "production";
  }
  async issue(
    account: StoredAccount,
    purpose: "verify" | "reset",
    application: string,
    invitation: boolean | "portal" = false,
    language = account.registrationLanguage ?? "es",
  ) {
    const t = (es: string, en: string) => language === "en" ? en : es;
    const token = randomBytes(32).toString("hex"),
      id = randomUUID();
    await this.db.sql.query(
      "INSERT INTO auth_token(id,namespace,user_id,purpose,expires_at) VALUES($1,$2,$3,$4,$5)",
      [
        digest(token),
        account.namespace,
        account.id,
        purpose,
        new Date(
          Date.now() + (purpose === "reset" && !invitation ? 30 : 1440) * 60000,
        ).toISOString(),
      ],
    );
    const origin =
      application === "contractor"
        ? process.env.SERVINEXO_CONTRACTOR_ORIGIN || "http://127.0.0.1:5180"
        : application === "admin"
          ? process.env.SERVINEXO_ADMIN_ORIGIN || "http://127.0.0.1:5181"
          : process.env.PUBLIC_SITE_URL ||
            process.env.SERVINEXO_WEB_ORIGIN ||
            "http://127.0.0.1:5175";
    const link = `${origin}/#/${purpose === "verify" ? "verify-email" : "reset-password"}?${new URLSearchParams({
      token, session: account.namespace, lang: language,
    })}`;
    const subject =
      invitation === "portal" ? t("Invitación a HOME CONNECT", "Invitation to HOME CONNECT") : invitation ? t("Invitación al equipo de HOME CONNECT", "Invitation to the HOME CONNECT team") : purpose === "verify"
        ? t("Confirma tu correo en HOME CONNECT", "Verify your email for HOME CONNECT")
        : t("Restablece tu contraseña de HOME CONNECT", "Reset your HOME CONNECT password");
    const action = invitation ? t("Aceptar invitación", "Accept invitation") : purpose === "verify" ? t("Confirmar correo", "Verify email") : t("Restablecer contraseña", "Reset password");
    const instructions = invitation
      ? t("Usa el enlace para activar tu acceso a Home Connect.", "Use this link to activate your Home Connect account.")
      : purpose === "verify"
        ? t("Confirma tu dirección de correo para habilitar las acciones de tu cuenta.", "Verify your email address to activate your account features.")
        : t("Usa el enlace para elegir una contraseña nueva. Al hacerlo se cerrarán tus sesiones anteriores.", "Use this link to choose a new password. This will sign you out of your previous sessions.");
    const expiry = purpose === "reset" && !invitation ? t("30 minutos", "30 minutes") : t("24 horas", "24 hours");
    const expires = t(`El enlace vence en ${expiry} y se puede usar una vez.`, `This link expires in ${expiry} and can only be used once.`);
    const ignore = t("Si no solicitaste esta acción, ignora este mensaje.", "If you did not request this action, ignore this message.");
    const record = {
      to: account.email,
      subject,
      text: `${subject}\n\n${instructions}\n\n${action}: ${link}\n\n${expires} ${ignore}`,
      createdAt: new Date().toISOString(),
      status: this.local ? "local" : "pending",
      userId: account.id,
    };
    if (!this.local && (!process.env.SMTP_HOST || !process.env.SMTP_FROM)) record.status = "failed";
    if (record.status === "pending") {
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
          : undefined,
        connectionTimeout: 10000,
      });
      try {
        await transport.sendMail({
          from: process.env.SMTP_FROM,
          to: record.to,
          subject: record.subject,
          text: record.text,
          html: `<!doctype html><html lang="${language}"><body style="margin:0;background:#eaf2fa;color:#173451;font-family:Arial,sans-serif"><main style="max-width:560px;margin:24px auto;padding:28px;background:#fff;border-top:6px solid #5c8cbd"><p style="font-weight:bold;color:#2e5378">HOME CONNECT</p><h1 style="font-size:23px">${html(subject)}</h1><p>${html(instructions)}</p><p><a href="${html(link)}" style="display:inline-block;padding:12px 20px;background:#5c8cbd;color:#101d2f;font-weight:bold;text-decoration:none;border-radius:6px">${html(action)}</a></p><p>${html(expires)}</p><p style="font-size:13px">${html(ignore)}</p></main></body></html>`,
        });
        record.status = "sent";
      } catch {
        record.status = "failed";
      }
    }
    await this.db.sql.transaction(async (tx) => {
      if (record.status === "failed")
        await tx.query("DELETE FROM auth_token WHERE id=$1", [digest(token)]);
      else
        await tx.query(
          "DELETE FROM auth_token WHERE namespace=$1 AND user_id=$2 AND purpose=$3 AND id<>$4",
          [account.namespace, account.id, purpose, digest(token)],
        );
      // Production records deliberately exclude the bearer link and message body.
      await tx.query(
      "INSERT INTO mail_mail(id,namespace,data) VALUES($1,$2,$3)",
      [
        id,
        account.namespace,
        JSON.stringify(this.local ? record : { ...record, text: undefined }),
      ],
      );
    });
    return record.status;
  }
  async consume(token: string, purpose: "verify" | "reset", tx: Transaction | Database["sql"] = this.db.sql) {
    const result = await tx.query<{
      namespace: string;
      user_id: string;
    }>(
      "DELETE FROM auth_token WHERE id=$1 AND purpose=$2 AND expires_at>now() RETURNING namespace,user_id",
      [digest(token), purpose],
    );
    if (!result.rows[0])
      throw Error("El enlace no es válido, ya se utilizó o ha vencido.");
    return result.rows[0];
  }
  async localInbox(namespace: string, userId: string) {
    if (!this.local) return [];
    return (
      await this.db.sql.query<{ data: any }>(
        "SELECT data FROM mail_mail WHERE namespace=$1 AND data->>'userId'=$2 ORDER BY data->>'createdAt' DESC LIMIT 10",
        [namespace, userId],
      )
    ).rows.map((r) => r.data);
  }
}
