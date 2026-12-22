import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { Database, type StoredAccount } from "../database/database";
import type {
  AuthUser,
  AuthSession,
  RegisterInput,
  AccountRole,
} from "../../src/auth/types";
import { demoAccountPassword, demoAccounts } from "../../src/data/demo-accounts";
import { digest, EmailService } from "./email";
import { createRecoveryCodes, enrollmentSecret, matchingStep, mfaAvailable, openSecret, recoveryHash, sealSecret } from "./totp";
import type { ContractorPreferences } from "../../src/domain/contractor-settings";
import { suspendedNow, type ManagedAccount, type Suspension } from "../../src/domain/admin-operations";
import { sessionHours } from "../../src/domain/platform-security";
import type { Transaction } from "@electric-sql/pglite";
import { emptyPlatformRoles, platformRolesKey, type PlatformRoleState, type PlatformStaff } from "../../src/domain/platform-roles";
import {
  defaultTeamRules,
  type TeamEvent,
  type TeamMemberView,
  type TeamPermissions,
  type TeamRole,
  type TeamRules,
} from "../../src/domain/contractor-team";
type Factor = { sealed: string; lastStep: number; recovery: string[] };
type Account = StoredAccount & { recentLogins?: string[]; registeredAt?: string; factor?: Factor; suspension?: Suspension; adminInvited?: boolean };
export class SecondFactorError extends Error {}
type LoginSession = { accountId: string; namespace: string; expires: number };
export class Accounts {
  private accounts: Account[] = [];
  private sessions = new Map<string, LoginSession>();
  private teamRules = new Map<string, TeamRules>();
  private platformRules = new Map<string, PlatformRoleState>();
  private enrollments = new Map<string, { secret: string; until: number; token: string }>();
  readonly email: EmailService;
  constructor(
    private database: Database,
    accounts: StoredAccount[],
    private closed: {
      namespace: string;
      id: string;
      professional_id: string | null;
    }[] = [],
  ) {
    this.accounts = accounts;
    this.email = new EmailService(database);
  }
  private async persist(accounts = this.accounts) {
    await this.database.saveAccounts(accounts);
  }
  async loadSessions() {
    await this.database.sql.query("DELETE FROM auth_session WHERE expires_at<=now()");
    const { rows } = await this.database.sql.query<{
      token_hash: string; namespace: string; user_id: string; expires_at: string | Date;
    }>("SELECT token_hash,namespace,user_id,expires_at FROM auth_session");
    for (const row of rows) this.sessions.set(row.token_hash, {
      namespace: row.namespace, accountId: row.user_id, expires: new Date(row.expires_at).getTime(),
    });
  }
  private safe(account: Account): AuthUser {
    const { id, name, email, role, professionalId, demo, seoAccess, team } =
      account;
    const policy = account.delegatedAdmin ? this.platformRoles(account.namespace) : undefined;
    const delegated = policy?.roles.find((row) => row.id === policy.assignments[id]);
    return {
      id,
      name,
      email,
      role,
      ...(role === "admin" && account.delegatedAdmin && {
        platformAccess: {
          roleId: delegated?.id ?? "", name: delegated?.name ?? "Sin rol activo",
          active: delegated?.active ?? false, grants: delegated?.grants ?? {},
        },
      }),
      professionalId,
      seoAccess,
      ...(team && {
        team,
        teamAccess: this.rules(account.namespace, professionalId!)[team.role],
      }),
      demo,
      emailVerified: account.demo || account.emailVerified === true,
      ...(role === "contractor" ? { contractorPreferences: account.contractorPreferences } : {}),
      ...(["contractor", "admin"].includes(role) ? { mfaEnabled: Boolean(account.factor) } : {}),
      ...(account.role === "owner" && account.settings
        ? { settings: account.settings }
        : {}),
    };
  }
  private teamKey(namespace: string, professionalId: string) {
    return JSON.stringify([namespace, professionalId]);
  }
  async loadPlatformRoles() {
    const { rows } = await this.database.sql.query<{ namespace: string; data: PlatformRoleState }>(
      "SELECT namespace,data FROM ir_config_parameter WHERE id=$1",
      [platformRolesKey],
    );
    this.platformRules = new Map(rows.map((row) => [row.namespace, row.data]));
  }
  platformRoles(namespace: string) {
    return this.platformRules.get(namespace) ?? emptyPlatformRoles;
  }
  setPlatformRoles(namespace: string, policy: PlatformRoleState) {
    this.platformRules.set(namespace, policy);
  }
  platformStaff(namespace: string): PlatformStaff[] {
    const { assignments } = this.platformRoles(namespace);
    return this.accounts.filter((item) => item.namespace === namespace && item.role === "admin").map((item) => ({
      id: item.id, name: item.name, email: item.email,
      roleId: item.delegatedAdmin ? assignments[item.id] : undefined,
      invited: Boolean(item.adminInvited), suspended: suspendedNow(item.suspension), protected: !item.delegatedAdmin,
    }));
  }
  platformExternalCounts(namespace: string) {
    const records = this.accounts.filter((item) => item.namespace === namespace);
    return {
      owner: records.filter((item) => item.role === "owner").length,
      contractor: records.filter((item) => item.role === "contractor" && !item.team).length,
      team: records.filter((item) => item.role === "contractor" && item.team).length,
      seo: records.filter((item) => item.role === "seo").length,
    };
  }
  securityCoverage(namespace: string) {
    const active = this.accounts.filter((item) =>
      item.namespace === namespace &&
      !suspendedNow(item.suspension) &&
      !item.adminInvited &&
      (!item.team || (item.team.active && item.emailVerified && this.companyActive(item))) &&
      (process.env.NODE_ENV !== "production" || !item.demo),
    );
    const eligible = active.filter(({ role }) => role === "admin" || role === "contractor");
    return {
      active: active.length,
      eligibleForMfa: eligible.length,
      withMfa: eligible.filter((item) => item.factor).length,
      names: new Map(active.map(({ id, name }) => [id, name])),
      owners: active.filter(({ role }) => role === "owner").length,
      contractors: active.filter(({ role }) => role === "contractor").length,
    };
  }
  private rules(namespace: string, professionalId: string) {
    return (
      this.teamRules.get(this.teamKey(namespace, professionalId)) ||
      defaultTeamRules()
    );
  }
  async loadTeamRules() {
    const result = await this.database.sql.query<{
      namespace: string;
      professional_id: string;
      data: TeamRules;
    }>("SELECT namespace,professional_id,data FROM contractor_team_role");
    for (const { namespace, professional_id, data } of result.rows)
      this.teamRules.set(this.teamKey(namespace, professional_id), data);
  }
  private companyActive(account: Account) {
    return (
      !account.team ||
      (Boolean(account.professionalId) &&
        this.accounts.some(
          (primary) =>
            primary.namespace === account.namespace &&
            primary.role === "contractor" &&
            !primary.team &&
            !suspendedNow(primary.suspension) &&
            primary.professionalId === account.professionalId,
        ))
    );
  }
  private memberView(account: Account): TeamMemberView {
    return {
      id: account.id,
      name: account.name,
      email: account.email,
      primary: !account.team,
      role: account.team?.role ?? "administrator",
      status: account.team
        ? !account.team.active
          ? "inactive"
          : !account.emailVerified
            ? "invited"
            : "active"
        : "active",
      lastAccess: account.recentLogins?.[0],
    };
  }
  private async logTeam(
    account: Account,
    action: TeamEvent["action"],
    target?: string,
    tx: Pick<Transaction, "query"> = this.database.sql,
  ) {
    if (account.role !== "contractor" || !account.professionalId) return;
    const event: TeamEvent = {
      id: randomUUID(),
      at: new Date().toISOString(),
      actor: account.name,
      target,
      action,
    };
    await tx.query(
      "INSERT INTO contractor_team_activity(namespace,professional_id,id,occurred_at,data) VALUES($1,$2,$3,$4,$5)",
      [
        account.namespace,
        account.professionalId,
        event.id,
        event.at,
        JSON.stringify(event),
      ],
    );
  }
  async getTeam(namespace: string, professionalId: string) {
    const users = this.accounts
      .filter(
        (a) =>
          a.namespace === namespace &&
          a.role === "contractor" &&
          a.professionalId === professionalId,
      )
      .map((a) => this.memberView(a))
      .sort(
        (a, b) =>
          Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name),
      );
    const events = (
      await this.database.sql.query<{ data: TeamEvent }>(
        "SELECT data FROM contractor_team_activity WHERE namespace=$1 AND professional_id=$2 ORDER BY occurred_at DESC,id DESC LIMIT 200",
        [namespace, professionalId],
      )
    ).rows.map(({ data }) => data);
    return {
      users,
      rules: this.rules(namespace, professionalId),
      events,
      localInvites: this.email.local,
    };
  }
  managedAccounts(namespace: string): ManagedAccount[] {
    return this.accounts.flatMap((item) => item.namespace === namespace && (item.role === "owner" || item.role === "contractor") ? [{
      id: item.id, name: item.name, email: item.email, role: item.role, professionalId: item.professionalId,
      county: item.registrationCounty, verified: Boolean(item.demo || item.emailVerified),
      phone: item.role === "owner" ? item.settings?.phone : undefined,
      area: item.role === "owner" ? item.settings?.area : undefined,
      demo: item.demo, team: Boolean(item.team), invited: Boolean(item.adminInvited), lastAccess: item.recentLogins?.[0], registeredAt: item.registeredAt,
      suspension: item.suspension,
    }] : []);
  }
  private administrativeAccount(namespace: string, id: string) {
    const account = this.accounts.find((item) => item.namespace === namespace && item.id === id && (item.role === "owner" || item.role === "contractor" || (item.role === "admin" && item.delegatedAdmin)));
    if (!account) throw Error("Cuenta no disponible para esta operación.");
    return account;
  }
  async saveAdministrativeAccount(
    namespace: string, id: string, fields: { name: string; contact?: Pick<NonNullable<AuthUser["settings"]>, "phone" | "area"> } | { suspension: Suspension | undefined },
    alongside: (save: (tx: Transaction) => Promise<void>) => Promise<void>,
  ) {
    const account = this.administrativeAccount(namespace, id);
    const updated = "name" in fields
      ? { ...account, name: fields.name, settings: fields.contact ? { ...account.settings, ...fields.contact } : account.settings }
      : { ...account, suspension: fields.suspension };
    await alongside(async (tx) => {
      await tx.query("UPDATE res_users SET data=$3 WHERE namespace=$1 AND id=$2", [namespace, id, JSON.stringify(updated)]);
    });
    Object.assign(account, updated);
    if (suspendedNow(account.suspension)) {
      await this.revoke(namespace, id);
      if (account.professionalId && !account.team)
        for (const member of this.accounts)
          if (member.team && member.namespace === namespace && member.professionalId === account.professionalId) await this.revoke(namespace, member.id);
    }
  }
  async inviteAdministrativeAccount(
    namespace: string, input: { name: string; email: string; role: "owner" | "contractor" | "admin"; county?: string },
    professionalId: string | undefined, alongside: (save: (tx: Transaction) => Promise<void>, accountId: string) => Promise<void>,
  ) {
    if (!this.email.local && (!process.env.SMTP_HOST || !process.env.SMTP_FROM)) throw Error("El servicio de correo debe estar configurado para invitar usuarios.");
    if (this.accounts.some((item) => item.namespace === namespace && item.email === input.email.toLowerCase()))
      throw Error("Ese correo ya está registrado.");
    const salt = randomBytes(16).toString("hex");
    const account: Account = { id: randomUUID(), namespace, name: input.name, email: input.email.toLowerCase(),
      role: input.role, delegatedAdmin: input.role === "admin" || undefined, registrationCounty: input.county, professionalId, salt,
      hash: scryptSync(randomBytes(32).toString("hex"), salt, 64).toString("hex"),
      emailVerified: false, demo: false, adminInvited: true, registeredAt: new Date().toISOString() };
    await alongside(async (tx) => {
      await tx.query("INSERT INTO res_users(namespace,id,position,data) VALUES($1,$2,0,$3)", [namespace, account.id, JSON.stringify(account)]);
    }, account.id);
    this.accounts.push(account);
    return this.resendAdministrativeInvitation(namespace, account.id);
  }
  async resendAdministrativeInvitation(namespace: string, id: string) {
    const account = this.administrativeAccount(namespace, id);
    if (!account.adminInvited || suspendedNow(account.suspension)) throw Error("La cuenta no tiene una invitación pendiente activa.");
    try { return await this.email.issue(account, "reset", account.role === "owner" ? "web" : account.role, "portal"); }
    catch { return "failed"; }
  }
  async administrativeInvitation(namespace: string, id: string) {
    const account = this.administrativeAccount(namespace, id);
    if (!this.email.local || !account.adminInvited || suspendedNow(account.suspension)) throw Error("El enlace de prueba no está disponible.");
    const inbox = await this.email.localInbox(namespace, id);
    const link = inbox.find((item) => item.subject === "Invitación a HOME CONNECT")?.text?.match(/https?:\/\/\S+/)?.[0];
    if (!link) throw Error("Reenvía la invitación para generar un enlace nuevo.");
    return link;
  }
  private managedMember(namespace: string, user: AuthUser, id: string) {
    const account = this.accounts.find(
      (item) =>
        item.id === id &&
        item.namespace === namespace &&
        item.role === "contractor" &&
        item.professionalId === user.professionalId &&
        item.team,
    );
    if (!account || account.id === user.id)
      throw Error("No puedes gestionar esta cuenta.");
    return account;
  }
  async saveTeamMember(
    namespace: string,
    user: AuthUser,
    data:
      | { action: "invite"; name: string; email: string; role: TeamRole }
      | { action: "edit"; id: string; name: string; role: TeamRole }
      | { action: "status"; id: string; active: boolean },
  ) {
    const actor = this.accounts.find(
      (item) => item.id === user.id && item.namespace === namespace,
    )!;
    let updated: Account;
    if (data.action === "invite") {
      if (
        !this.email.local &&
        (!process.env.SMTP_HOST || !process.env.SMTP_FROM)
      )
        throw Error("El correo de invitaciones aún no está configurado.");
      if (
        this.accounts.some(
          (item) =>
            item.namespace === namespace &&
            item.email === data.email.toLowerCase(),
        )
      )
        throw Error("Ese correo ya tiene una cuenta.");
      const salt = randomBytes(16).toString("hex");
      updated = {
        namespace,
        id: randomUUID(),
        name: data.name,
        email: data.email.toLowerCase(),
        role: "contractor",
        professionalId: actor.professionalId,
        demo: false,
        emailVerified: false,
        team: { role: data.role, active: true },
        registeredAt: new Date().toISOString(),
        salt,
        hash: scryptSync(randomBytes(32).toString("hex"), salt, 64).toString(
          "hex",
        ),
      };
    } else {
      const current = this.managedMember(namespace, user, data.id);
      updated =
        data.action === "edit"
          ? {
              ...current,
              name: data.name,
              team: { ...current.team!, role: data.role },
            }
          : { ...current, team: { ...current.team!, active: data.active } };
    }
    await this.database.sql.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO res_users(namespace,id,position,data) VALUES($1,$2,0,$3) ON CONFLICT(namespace,kind,id) DO UPDATE SET data=excluded.data",
        [namespace, updated.id, JSON.stringify(updated)],
      );
      const action =
        data.action === "status"
          ? data.active
            ? "activate"
            : "deactivate"
          : data.action;
      await this.logTeam(actor, action, updated.name, tx);
      if (data.action === "status" && !data.active)
        await tx.query(
          "DELETE FROM auth_token WHERE namespace=$1 AND user_id=$2",
          [namespace, updated.id],
        );
    });
    this.accounts = [
      ...this.accounts.filter(
        (item) => item.id !== updated.id || item.namespace !== namespace,
      ),
      updated,
    ];
    if (!updated.team!.active) await this.revoke(namespace, updated.id);
    const delivery =
      data.action === "invite"
        ? await this.sendTeamInvitation(updated)
        : undefined;
    return { member: this.memberView(updated), delivery };
  }
  private async sendTeamInvitation(account: Account) {
    try {
      return await this.email.issue(account, "reset", "contractor", true);
    } catch {
      return "failed";
    }
  }
  async resendTeamInvitation(namespace: string, user: AuthUser, id: string) {
    const account = this.managedMember(namespace, user, id);
    if (!account.team?.active || account.emailVerified)
      throw Error("La cuenta no tiene una invitación pendiente.");
    const delivery = await this.sendTeamInvitation(account);
    const actor = this.accounts.find(
      (item) => item.id === user.id && item.namespace === namespace,
    )!;
    await this.logTeam(actor, "resend", account.name);
    return { delivery };
  }
  async teamInvitation(namespace: string, user: AuthUser, id: string) {
    const account = this.managedMember(namespace, user, id);
    if (!this.email.local || !account.team?.active || account.emailVerified)
      throw Error("La invitación local no está disponible.");
    const messages = await this.email.localInbox(namespace, id);
    const link = messages
      .find((item) => item.subject === "Invitación al equipo de HOME CONNECT")
      ?.text.match(/https?:\/\/\S+/)?.[0];
    if (!link)
      throw Error("Reenvía la invitación para generar un enlace de prueba.");
    return { link };
  }
  async saveTeamRole(
    namespace: string,
    user: AuthUser,
    role: Exclude<TeamRole, "administrator">,
    permissions: TeamPermissions,
  ) {
    const actor = this.accounts.find(
      (item) => item.id === user.id && item.namespace === namespace,
    )!;
    const professionalId = actor.professionalId!;
    const rules = {
      ...this.rules(namespace, professionalId),
      [role]: {
        ...permissions,
        permissions: "none" as const,
        account: "write" as const,
      },
    };
    await this.database.sql.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO contractor_team_role(namespace,professional_id,data) VALUES($1,$2,$3) ON CONFLICT(namespace,professional_id) DO UPDATE SET data=excluded.data",
        [namespace, professionalId, JSON.stringify(rules)],
      );
      await this.logTeam(actor, "permissions", role, tx);
    });
    this.teamRules.set(this.teamKey(namespace, professionalId), rules);
  }
  private async revoke(namespace: string, userId: string, except = "") {
    const keep = except ? digest(except) : "";
    await this.database.sql.query(
      "DELETE FROM auth_session WHERE namespace=$1 AND user_id=$2 AND token_hash<>$3",
      [namespace, userId, keep],
    );
    for (const [token, session] of this.sessions)
      if (session.namespace === namespace && session.accountId === userId && token !== keep)
        this.sessions.delete(token);
  }
  private async issue(account: Account): Promise<AuthSession> {
    const token = randomBytes(32).toString("hex");
    const key = digest(token);
    const expires = Date.now() + sessionHours * 3_600_000;
    await this.database.sql.query(
      "INSERT INTO auth_session(token_hash,namespace,user_id,expires_at) VALUES($1,$2,$3,$4)",
      [key, account.namespace, account.id, new Date(expires).toISOString()],
    );
    this.sessions.set(key, {
      accountId: account.id,
      namespace: account.namespace,
      expires,
    });
    return { token, user: this.safe(account) };
  }
  async seed(namespace: string) {
    if (process.env.NODE_ENV === "production") return;
    const start = this.accounts.length;
    for (const sample of demoAccounts) {
      if (
        this.closed.some(
          (row) => row.namespace === namespace && row.id === sample.id,
        )
      )
        continue;
      if (
        this.accounts.some(
          (a) => a.namespace === namespace && a.email === sample.email,
        )
      )
        continue;
      const salt = randomBytes(16).toString("hex");
      this.accounts.push({
        ...sample,
        role: sample.role as AccountRole,
        namespace,
        salt,
        hash: scryptSync(demoAccountPassword, salt, 64).toString("hex"),
        demo: true,
        ...(sample.id === "demo-contractor" ? { professionalId: "ruiz" } : {}),
      });
    }
    if (namespace === "default") {
      const members = [
        { id: "sample-admin-reader", name: "Observador de muestra", email: "observador@example.test",
          role: "admin" as const, delegatedAdmin: true },
        { id: "sample-team-viewer", name: "Asistente de muestra", email: "asistente@example.test",
          role: "contractor" as const, professionalId: "ruiz", team: { role: "viewer" as const, active: false } },
      ];
      for (const member of members) {
        if (this.accounts.some((row) => row.namespace === namespace && (row.id === member.id || row.email === member.email)) ||
          this.closed.some((row) => row.namespace === namespace && row.id === member.id)) continue;
        const salt = randomBytes(16).toString("hex");
        this.accounts.push({ ...member, namespace, salt, hash: scryptSync(randomUUID(), salt, 64).toString("hex"),
          demo: true, adminInvited: true });
      }
    }
    await this.persist(this.accounts.slice(start));
  }
  async register(
    namespace: string,
    input: RegisterInput,
    professionalId?: string,
  ) {
    await this.seed(namespace);
    if (
      this.accounts.some(
        (a) =>
          a.namespace === namespace && a.email === input.email.toLowerCase(),
      )
    )
      throw Error("Este correo ya tiene una cuenta. Inicia sesión.");
    const salt = randomBytes(16).toString("hex");
    const account: Account = {
      id: randomUUID(),
      name: input.name,
      email: input.email.toLowerCase(),
      role: input.role,
      registrationCounty: input.registrationCounty,
      registrationLanguage: input.language,
      ...(input.role === "contractor" && {
        registrationCity: input.city,
        registrationZip: input.registrationZip,
      }),
      registeredAt: new Date().toISOString(),
      professionalId,
      demo: false,
      emailVerified: false,
      namespace,
      salt,
      hash: scryptSync(input.password, salt, 64).toString("hex"),
    };
    this.accounts.push(account);
    await this.persist([account]);
    await this.email.issue(
      account,
      "verify",
      input.role === "owner" ? "web" : "contractor",
    );
    return this.issue(account);
  }
  async login(
    namespace: string,
    email: string,
    password: string,
    application: string,
    code = "",
  ) {
    await this.seed(namespace);
    const account = this.accounts.find(
      (a) => a.namespace === namespace && a.email === email.toLowerCase(),
    );
    if (process.env.NODE_ENV === "production" && account?.demo)
      throw Error("Las cuentas de muestra no están habilitadas en producción.");
    if (
      !account ||
      !timingSafeEqual(
        Buffer.from(account.hash, "hex"),
        scryptSync(password, account.salt, 64),
      )
    )
      throw Error("Correo o contraseña incorrectos.");
    const expected = application === "web" ? "owner" : application;
    if (
      account.role !== expected &&
      !(application === "public" && (account.role === "owner" || account.role === "contractor")) &&
      !(application === "admin" && account.role === "seo")
    )
      throw Error(
        "Esta cuenta pertenece a otro portal. Usa el acceso correspondiente.",
      );
    if (
      account.team &&
      (!account.team.active ||
        !account.emailVerified ||
        !this.companyActive(account))
    )
      throw Error("La cuenta no está activa o falta aceptar la invitación.");
    if (suspendedNow(account.suspension) || account.adminInvited)
      throw Error("La cuenta está suspendida o falta aceptar la invitación.");
    const factor = this.verifyFactor(account, code);
    if (["owner", "contractor", "admin"].includes(account.role)) {
      const recentLogins = [
        new Date().toISOString(),
        ...(account.recentLogins ?? []),
      ].slice(0, 10);
      const updated = { ...account, recentLogins, factor };
      await this.persist([updated]);
      Object.assign(account, updated);
      if (account.role === "contractor") await this.logTeam(account, "login");
    }
    return this.issue(account);
  }
  private verifyFactor(account: Account, code: string) {
    const factor = account.factor;
    if (!factor) return;
    if (!code) throw new SecondFactorError("Ingresa el código de tu aplicación o un código de recuperación.");
    const recovery = recoveryHash(code);
    if (factor.recovery.includes(recovery))
      return { ...factor, recovery: factor.recovery.filter((item) => item !== recovery) };
    const step = matchingStep(openSecret(factor.sealed), code.trim(), factor.lastStep);
    if (step === undefined) throw new SecondFactorError("El código no es válido, ya se usó o venció.");
    return { ...factor, lastStep: step };
  }
  private contractor(namespace: string, userId: string) {
    const account = this.accounts.find((item) => item.namespace === namespace && item.id === userId && (item.role === "contractor" || item.role === "admin"));
    if (!account) throw Error("Cuenta no disponible.");
    return account;
  }
  private checkPassword(account: Account, password: string) {
    if (!timingSafeEqual(Buffer.from(account.hash, "hex"), scryptSync(password, account.salt, 64)))
      throw Error("La contraseña actual es incorrecta.");
  }
  async saveContractorPreferences(namespace: string, id: string, preferences: ContractorPreferences, alongside?: (save: (tx: Transaction) => Promise<void>) => Promise<void>) {
    const account = this.contractor(namespace, id);
    const updated = { ...account, contractorPreferences: preferences };
    if (alongside) await alongside(async (tx) => {
      await tx.query("UPDATE res_users SET data=$3 WHERE namespace=$1 AND id=$2", [namespace, id, JSON.stringify(updated)]);
    });
    else await this.persist([updated]);
    Object.assign(account, updated);
  }
  async contractorSecurity(namespace: string, id: string, token: string, revoke = false) {
    const account = this.contractor(namespace, id);
    if (revoke) await this.revoke(namespace, id, token);
    return { ...this.security(namespace, id, token), mfaAvailable: mfaAvailable(),
      mfaEnabled: Boolean(account.factor), recoveryRemaining: account.factor?.recovery.length ?? 0 };
  }
  async changeContractorPassword(namespace: string, id: string, token: string, password: string, next: string, code: string) {
    const account = this.contractor(namespace, id);
    this.checkPassword(account, password);
    if (password === next) throw Error("Elige una contraseña distinta a la actual.");
    const factor = this.verifyFactor(account, code);
    const salt = randomBytes(16).toString("hex");
    const updated = { ...account, salt, hash: scryptSync(next, salt, 64).toString("hex"), factor };
    await this.persist([updated]);
    Object.assign(account, updated);
    this.enrollments.delete(this.teamKey(namespace, id));
    await this.database.sql.query("DELETE FROM auth_token WHERE namespace=$1 AND user_id=$2 AND purpose='reset'", [namespace, id]);
    return this.contractorSecurity(namespace, id, token, true);
  }
  beginMfa(namespace: string, id: string, token: string, password: string) {
    const account = this.contractor(namespace, id);
    this.checkPassword(account, password);
    if (!mfaAvailable() || account.factor) throw Error("La autenticación multifactor no se puede configurar en este momento.");
    const secret = enrollmentSecret();
    const now = Date.now();
    for (const [key, entry] of this.enrollments) if (entry.until <= now) this.enrollments.delete(key);
    this.enrollments.set(this.teamKey(namespace, id), { secret, until: now + 600_000, token });
    return { secret, email: account.email };
  }
  async enableMfa(namespace: string, id: string, token: string, code: string) {
    const account = this.contractor(namespace, id);
    const key = this.teamKey(namespace, id);
    const pending = this.enrollments.get(key);
    if (!pending || pending.token !== token || pending.until < Date.now() || account.factor)
      throw Error("La configuración venció. Vuelve a iniciarla.");
    const step = matchingStep(pending.secret, code, -1);
    if (step === undefined) throw Error("Verifica el código de tu aplicación.");
    const recovery = createRecoveryCodes();
    const factor = { sealed: sealSecret(pending.secret), lastStep: step, recovery: recovery.map(recoveryHash) };
    await this.persist([{ ...account, factor }]);
    account.factor = factor;
    this.enrollments.delete(key);
    return { recovery, security: await this.contractorSecurity(namespace, id, token, true) };
  }
  async disableMfa(namespace: string, id: string, token: string, password: string, code: string) {
    const account = this.contractor(namespace, id);
    this.checkPassword(account, password);
    if (!account.factor) throw Error("La autenticación multifactor está desactivada.");
    this.verifyFactor(account, code);
    await this.persist([{ ...account, factor: undefined }]);
    delete account.factor;
    return this.contractorSecurity(namespace, id, token, true);
  }
  async updateOwner(
    namespace: string,
    userId: string,
    name: string | undefined,
    settings: NonNullable<AuthUser["settings"]>,
  ) {
    const account = this.accounts.find(
      (a) => a.namespace === namespace && a.id === userId && a.role === "owner",
    );
    if (!account) throw Error("Cuenta no disponible.");
    const updated = {
      ...account,
      name: name ?? account.name,
      settings: { ...account.settings, ...settings },
    };
    await this.persist([updated]);
    Object.assign(account, updated);
  }
  security(
    namespace: string,
    userId: string,
    current: string,
  ) {
    const currentHash = digest(current);
    const sessions = [];
    for (const [key, s] of this.sessions) {
      if (
        s.namespace !== namespace ||
        s.accountId !== userId ||
        s.expires <= Date.now()
      )
        continue;
      sessions.push({ current: key === currentHash, expires: s.expires });
    }
    return {
      sessions,
      recent:
        this.accounts.find((a) => a.namespace === namespace && a.id === userId)
          ?.recentLogins ?? [],
    };
  }
  async revokeOtherSessions(namespace: string, userId: string, token: string) {
    await this.revoke(namespace, userId, token);
    return this.security(namespace, userId, token);
  }
  user(namespace: string, token: string): AuthUser | null {
    if (!token) return null;
    const session = this.sessions.get(digest(token));
    if (
      !session ||
      session.namespace !== namespace ||
      session.expires < Date.now()
    )
      return null;
    const account = this.accounts.find(
      (a) => a.namespace === namespace && a.id === session.accountId,
    );
    return account && !suspendedNow(account.suspension) && !account.adminInvited &&
      (!account.team ||
        (account.team.active &&
          account.emailVerified &&
          this.companyActive(account)))
      ? this.safe(account)
      : null;
  }
  ownerName(namespace: string, id: string) {
    return this.accounts.find(
      (a) => a.namespace === namespace && a.id === id && a.role === "owner",
    )?.name;
  }
  async logout(namespace: string, token: string) {
    const user = this.user(namespace, token);
    const key = digest(token);
    await this.database.sql.query("DELETE FROM auth_session WHERE namespace=$1 AND token_hash=$2", [namespace, key]);
    if (this.sessions.get(key)?.namespace === namespace) this.sessions.delete(key);
    const account = this.accounts.find(
      (item) => item.id === user?.id && item.namespace === namespace,
    );
    if (account) await this.logTeam(account, "logout");
  }
  retiredProfile(namespace: string, id: unknown) {
    return (
      !!id &&
      this.closed.some(
        (row) => row.namespace === namespace && row.professional_id === id,
      )
    );
  }
  async close(namespace: string, userId: string, password: string, code = "") {
    const account = this.accounts.find(
      (a) => a.namespace === namespace && a.id === userId,
    );
    if (
      !account ||
      !timingSafeEqual(
        Buffer.from(account.hash, "hex"),
        scryptSync(password, account.salt, 64),
      )
    )
      return false;
    this.verifyFactor(account, code);
    const params = [namespace, userId];
    await this.database.sql.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO closed_account(namespace,id,professional_id) VALUES($1,$2,$3)",
        [...params, account.team ? null : (account.professionalId ?? null)],
      );
      await tx.query(
        "DELETE FROM res_users WHERE namespace=$1 AND id=$2",
        params,
      );
      await tx.query(
        "DELETE FROM auth_token WHERE namespace=$1 AND user_id=$2",
        params,
      );
      await tx.query(
        "DELETE FROM mail_mail WHERE namespace=$1 AND data->>'userId'=$2",
        params,
      );
      await tx.query(
        "DELETE FROM google_business_connection WHERE namespace=$1 AND id=$2",
        params,
      );
      await tx.query(
        "DELETE FROM google_oauth_state WHERE data->>'namespace'=$1 AND data->>'userId'=$2",
        params,
      );
      if (account.professionalId && !account.team)
        await tx.query(
          "UPDATE res_partner SET data=jsonb_set(data,'{publication}','\"draft\"') WHERE namespace=$1 AND id=$2 AND kind='contractor'",
          [namespace, account.professionalId],
        );
      await this.logTeam(account, "close", undefined, tx);
    });
    this.closed.push({
      namespace,
      id: userId,
      professional_id: account.team ? null : (account.professionalId ?? null),
    });
    this.accounts = this.accounts.filter((a) => a !== account);
    await this.revoke(namespace, userId);
    if (!account.team)
      for (const member of this.accounts)
        if (member.team && member.namespace === namespace && member.professionalId === account.professionalId)
          await this.revoke(namespace, member.id);
    return true;
  }
  async resend(user: AuthUser, application: string, language?: "es" | "en") {
    const account = this.accounts.find((a) => a.id === user.id);
    if (account && !account.team && !account.emailVerified && !account.demo) {
      const status = await this.email.issue(account, "verify", application, false, language);
      if (status === "failed") throw Error("No se pudo enviar el correo. Inténtalo más tarde.");
    }
  }
  async forgot(namespace: string, email: string, application: string, language?: "es" | "en") {
    await this.seed(namespace);
    const account = this.accounts.find(
      (a) =>
        a.namespace === namespace &&
        a.email === email.trim().toLowerCase() &&
        (a.role === (application === "web" ? "owner" : application) ||
          (application === "public" && (a.role === "owner" || a.role === "contractor")) ||
          (application === "admin" && a.role === "seo")),
    );
    if (
      account &&
      (!account.team || (account.team.active && this.companyActive(account)))
    )
      await this.email.issue(
        account,
        "reset",
        application === "public" ? (account.role === "owner" ? "web" : "contractor") : application,
        account.adminInvited ? "portal" : Boolean(account.team && !account.emailVerified),
        language,
      );
  }
  async verify(token: string) {
    const account = await this.database.sql.transaction(async (tx) => {
      const target = await this.email.consume(token, "verify", tx);
      const existing = this.accounts.find(
        (a) => a.namespace === target.namespace && a.id === target.user_id,
      );
      if (!existing) throw Error("La cuenta no existe.");
      await tx.query("UPDATE res_users SET data=$3 WHERE namespace=$1 AND id=$2",
        [existing.namespace, existing.id, JSON.stringify({ ...existing, emailVerified: true })]);
      return existing;
    });
    account.emailVerified = true;
  }
  seoUsers(namespace: string) {
    return this.accounts
      .filter((a) => a.namespace === namespace && a.role === "seo")
      .map((a) => this.safe(a));
  }
  async saveSeoUser(
    namespace: string,
    input: {
      id?: string;
      name: string;
      email: string;
      seoAccess: NonNullable<AuthUser["seoAccess"]>;
    },
    actorId: string,
  ) {
    let account = input.id
      ? this.accounts.find(
          (a) =>
            a.namespace === namespace && a.id === input.id && a.role === "seo",
        )
      : undefined;
    if (input.id && !account) throw Error("Usuario SEO no disponible.");
    if (account && account.email !== input.email.toLowerCase())
      throw Error(
        "El correo de una cuenta SEO existente se conserva. Crea otra invitación para un nuevo titular.",
      );
    const before = account ? this.safe(account) : null;
    if (account) account = structuredClone(account);
    if (
      this.accounts.some(
        (a) =>
          a.namespace === namespace &&
          a.email === input.email.toLowerCase() &&
          a.id !== account?.id,
      )
    )
      throw Error("El correo ya está registrado.");
    const created = !account;
    if (!account) {
      const salt = randomBytes(16).toString("hex");
      account = {
        id: randomUUID(),
        namespace,
        name: input.name,
        email: input.email.toLowerCase(),
        role: "seo",
        demo: false,
        emailVerified: false,
        salt,
        hash: scryptSync(randomBytes(32).toString("hex"), salt, 64).toString(
          "hex",
        ),
      };
    }
    Object.assign(account, {
      name: input.name,
      email: input.email.toLowerCase(),
      seoAccess: input.seoAccess,
    });
    const saved = account;
    await this.database.sql.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO prototype_dataset(namespace,data) VALUES($1,'{}') ON CONFLICT DO NOTHING",
        [namespace],
      );
      await tx.query(
        "INSERT INTO res_users(namespace,id,position,data) VALUES($1,$2,0,$3) ON CONFLICT(namespace,kind,id) DO UPDATE SET data=excluded.data",
        [namespace, saved.id, JSON.stringify(saved)],
      );
      await tx.query(
        "INSERT INTO local_seo_activity(namespace,id,professional_id,data) VALUES($1,$2,$3,$4)",
        [
          namespace,
          randomUUID(),
          "__accounts__",
          JSON.stringify({
            id: randomUUID(),
            at: new Date().toISOString(),
            actorId,
            action: "seo-access",
            detail: created
              ? "Usuario SEO invitado"
              : "Asignaciones SEO actualizadas",
            before,
            after: this.safe(saved),
          }),
        ],
      );
    });
    if (created) this.accounts.push(account);
    else
      this.accounts = this.accounts.map((a) =>
        a.id === saved.id && a.namespace === namespace ? saved : a,
      );
    if (created) await this.email.issue(account, "reset", "admin");
    return this.safe(account);
  }
  async reset(token: string, password: string) {
    const { account, updated, acceptsInvitation } = await this.database.sql.transaction(async (tx) => {
      const target = await this.email.consume(token, "reset", tx);
      const account = this.accounts.find(
        (a) => a.namespace === target.namespace && a.id === target.user_id,
      );
      if (!account) throw Error("La cuenta no existe.");
      if (suspendedNow(account.suspension)) throw Error("La cuenta no está activa.");
      if (account.team && (!account.team.active || !this.companyActive(account)))
        throw Error("El acceso al equipo no está activo.");
      const salt = randomBytes(16).toString("hex");
      const updated = {
        ...account, salt, hash: scryptSync(password, salt, 64).toString("hex"),
        emailVerified: Boolean(account.role === "seo" || account.team || account.adminInvited || account.emailVerified),
        adminInvited: undefined,
      };
      await tx.query("UPDATE res_users SET data=$3 WHERE namespace=$1 AND id=$2",
        [account.namespace, account.id, JSON.stringify(updated)]);
      await tx.query("DELETE FROM auth_session WHERE namespace=$1 AND user_id=$2",
        [account.namespace, account.id]);
      return { account, updated, acceptsInvitation: Boolean(account.team && !account.emailVerified) };
    });
    Object.assign(account, updated);
    this.enrollments.delete(this.teamKey(account.namespace, account.id));
    for (const [key, session] of this.sessions)
      if (session.accountId === account.id && session.namespace === account.namespace) this.sessions.delete(key);
    if (acceptsInvitation) await this.logTeam(account, "accept");
  }
}
