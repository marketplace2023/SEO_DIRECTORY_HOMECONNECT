import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiCheckCircle,
  PiClock,
  PiFunnel,
  PiIdentificationCard,
  PiPencilSimple,
  PiPlus,
  PiShieldCheck,
  PiUser,
  PiUsers,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { copy } from "@/components/ecosystem/primitives";
import {
  teamLevels,
  teamModules,
  teamRoleNames,
  teamRoles,
  type TeamEvent,
  type TeamLevel,
  type TeamMemberView,
  type TeamModule,
  type TeamPermissions,
  type TeamRole,
  type TeamWorkspace,
} from "@/domain/contractor-team";
import { normalize, type Language } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { contractorModules } from "../../app/routes";
import "../projects/projects-page.css";
import "./team-page.css";

const endpoint = "/api/contractor/team";
type View = "users" | "roles" | "activity";
type Editor = { member?: TeamMemberView };
type Changes = {
  role: Exclude<TeamRole, "administrator">;
  permissions: TeamPermissions;
};

function Panel({
  icon,
  title,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="cp-panel">
      <h2>
        {icon}
        {title}
        {action}
      </h2>
      <div className="cp-pad cp-flow">{children}</div>
    </section>
  );
}

export function TeamPage({ language }: { language: Language }) {
  const t = copy(language);
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<TeamWorkspace>();
  const [tab, setTab] = useState<View>("users");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const [filter, setFilter] = useState(false);
  const [eventType, setEventType] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [changes, setChanges] = useState<Changes>();
  const [confirm, setConfirm] = useState<TeamMemberView>();
  const [invitation, setInvitation] = useState<{
    link: string;
    name: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function reload() {
    setWorkspace(await apiRequest<TeamWorkspace>(endpoint));
  }
  useEffect(() => {
    let active = true;
    function refresh() {
      void apiRequest<TeamWorkspace>(endpoint)
        .then((data) => {
          if (active) setWorkspace(data);
        })
        .catch((cause: Error) => {
          if (active) setError(cause.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const statuses = {
    active: t("Activo", "Active"),
    inactive: t("Inactivo", "Inactive"),
    invited: t("Invitación pendiente", "Invited"),
  };
  const levelNames: Record<TeamLevel, string> = {
    none: t("Sin acceso", "No access"),
    read: t("Lectura", "Read"),
    write: t("Edición", "Edit"),
  };
  const eventNames: Record<TeamEvent["action"], string> = {
    login: t("Inicio de sesión", "Sign-in"),
    logout: t("Cierre de sesión", "Sign-out"),
    invite: t("Invitación creada", "Invitation created"),
    resend: t("Invitación reenviada", "Invitation resent"),
    accept: t("Invitación aceptada", "Invitation accepted"),
    activate: t("Usuario activado", "Member activated"),
    deactivate: t("Usuario desactivado", "Member deactivated"),
    edit: t("Usuario actualizado", "Member updated"),
    permissions: t("Permisos actualizados", "Permissions updated"),
    close: t("Cuenta cerrada", "Account closed"),
  };
  const roleName = (value: TeamRole) => teamRoleNames[value][language];
  const moduleName = (value: TeamModule) =>
    contractorModules.find((item) => item.key === value)?.[language] ?? value;
  const date = (value?: string) =>
    value
      ? new Intl.DateTimeFormat(language, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(value))
      : "—";
  const users = workspace?.users ?? [];
  const rows = users.filter(
    (item) =>
      (!status || item.status === status) &&
      (!role || item.role === role) &&
      normalize(
        [item.name, item.email, roleName(item.role)].join(" "),
      ).includes(normalize(query)),
  );
  const events = (workspace?.events ?? []).filter(
    (item) =>
      (!eventType || item.action === eventType) &&
      normalize(
        [
          item.actor,
          item.target &&
            (item.action === "permissions"
              ? roleName(item.target as TeamRole)
              : item.target),
          eventNames[item.action],
        ].join(" "),
      ).includes(normalize(query)),
  );

  async function perform(task: () => Promise<string | undefined>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setInvitation(undefined);
    try {
      const message = await task();
      if (message) setNotice(message);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function inviteMessage(delivery?: string) {
    if (delivery === "local")
      return t(
        "Invitación disponible como enlace de prueba.",
        "Invitation ready as a test link.",
      );
    if (delivery === "failed")
      return t(
        "Se guardó el usuario. El correo no salió. Puedes reenviar la invitación.",
        "The member was saved. Email delivery failed. You can resend the invitation.",
      );
    return t(
      "Invitación enviada al correo del usuario.",
      "Invitation sent to the member’s email.",
    );
  }
  function saveMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const member = editor?.member;
    void perform(async () => {
      const result = await apiRequest<{ delivery?: string }>(endpoint, {
        name: data.get("name"),
        role: data.get("role"),
        ...(member
          ? { action: "edit", id: member.id }
          : { action: "invite", email: data.get("email") }),
      });
      setEditor(undefined);
      setQuery("");
      setStatus("");
      setRole("");
      await reload();
      return member
        ? t("Usuario actualizado.", "Member updated.")
        : inviteMessage(result.delivery);
    });
  }
  function changeStatus(member: TeamMemberView) {
    void perform(async () => {
      const active = member.status === "inactive";
      await apiRequest(endpoint, { action: "status", id: member.id, active });
      setConfirm(undefined);
      await reload();
      return active
        ? t(
            "Usuario activado. Si aún no aceptó, reenvía la invitación.",
            "Member activated. Resend the invitation if it has not been accepted.",
          )
        : t(
            "Usuario desactivado y sesiones cerradas.",
            "Member deactivated and sessions closed.",
          );
    });
  }
  function savePermissions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changes) return;
    void perform(async () => {
      await apiRequest(endpoint, { action: "permissions", ...changes });
      setChanges(undefined);
      await reload();
      return t(
        "Permisos actualizados para el rol.",
        "Role permissions updated.",
      );
    });
  }
  function selectTab(value: View) {
    setTab(value);
    setQuery("");
    setFilter(false);
    setEditor(undefined);
    setConfirm(undefined);
    setInvitation(undefined);
    if (value === "activity")
      void reload().catch((cause: Error) => setError(cause.message));
  }
  const metrics = [
    [PiUsers, t("Usuarios totales", "Total users"), users.length],
    [
      PiUser,
      t("Activos", "Active"),
      users.filter((item) => item.status === "active").length,
    ],
    [
      PiClock,
      t("Inactivos", "Inactive"),
      users.filter((item) => item.status === "inactive").length,
    ],
    [
      PiIdentificationCard,
      t("Invitaciones pendientes", "Pending invitations"),
      users.filter((item) => item.status === "invited").length,
    ],
    [
      PiShieldCheck,
      t("Roles configurados", "Configured roles"),
      workspace ? teamRoles.length : 0,
    ],
  ] as const;

  return (
    <section className="cp-page team-page">
      <header className="cp-title">
        <PiUsers aria-hidden="true" />
        <h1>{t("Usuarios y permisos", "Users and permissions")}</h1>
      </header>
      <p>
        {t(
          "Invita a tu equipo y define qué módulos puede consultar o editar cada rol.",
          "Invite your team and choose which modules each role can read or edit.",
        )}
      </p>
      <div className="cp-metrics team-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{workspace ? value : "—"}</strong>
              {label}
            </span>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="team-note">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="team-note">
          {notice}
        </p>
      )}
      {loading && <p role="status">{t("Cargando equipo…", "Loading team…")}</p>}
      {!loading && !workspace && (
        <button
          type="button"
          className="cp-button"
          onClick={() =>
            void perform(async () => {
              await reload();
              return undefined;
            })
          }
        >
          {t("Reintentar", "Retry")}
        </button>
      )}
      {workspace && (
        <>
          <div className="cp-actions">
            {(
              [
                [
                  "users",
                  t("Mis usuarios", "My users") + " (" + users.length + ")",
                ],
                ["roles", t("Roles y permisos", "Roles and permissions")],
                ["activity", t("Bitácora de accesos", "Access log")],
              ] as const
            ).map(([key, label]) => (
              <button
                type="button"
                className="cp-button"
                key={key}
                disabled={busy}
                aria-pressed={tab === key}
                onClick={() => selectTab(key)}
              >
                {label}
              </button>
            ))}
            {tab !== "roles" && (
              <>
                <label className="cp-search">
                  <input
                    aria-label={
                      tab === "users"
                        ? t("Buscar usuario", "Search user")
                        : t("Buscar en la bitácora", "Search the log")
                    }
                    placeholder={
                      tab === "users"
                        ? t("Nombre, correo o rol…", "Name, email or role…")
                        : t("Usuario o evento…", "User or event…")
                    }
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="cp-button"
                  aria-expanded={filter}
                  onClick={() => setFilter(!filter)}
                >
                  <PiFunnel aria-hidden="true" />
                  {t("Filtros", "Filters")}
                </button>
              </>
            )}
          </div>
          {filter && tab === "users" && (
            <div className="cp-actions">
              <label>
                {t("Rol", "Role")}{" "}
                <select
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  {teamRoles.map((value) => (
                    <option key={value} value={value}>
                      {roleName(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Estado", "Status")}{" "}
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  {Object.entries(statuses).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="cp-button"
                onClick={() => {
                  setStatus("");
                  setRole("");
                  setQuery("");
                }}
              >
                {t("Limpiar filtros", "Clear filters")}
              </button>
            </div>
          )}
          {filter && tab === "activity" && (
            <div className="cp-actions">
              <label>
                {t("Evento", "Event")}{" "}
                <select
                  value={eventType}
                  onChange={(event) => setEventType(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  {Object.entries(eventNames).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {tab === "users" && (
            <>
              {editor && (
                <Panel
                  icon={<PiIdentificationCard aria-hidden="true" />}
                  title={
                    editor.member
                      ? t("Editar usuario", "Edit user")
                      : t("Invitar a un usuario", "Invite a user")
                  }
                >
                  <form
                    key={editor.member?.id ?? "new"}
                    className="cp-form cp-flow team-editor"
                    onSubmit={saveMember}
                  >
                    <label>
                      {t("Nombre completo", "Full name")}
                      <input
                        autoFocus
                        name="name"
                        required
                        minLength={2}
                        maxLength={100}
                        defaultValue={editor.member?.name}
                      />
                    </label>
                    <label>
                      {t("Correo electrónico", "Email")}
                      <input
                        name="email"
                        type="email"
                        required
                        maxLength={160}
                        defaultValue={editor.member?.email}
                        readOnly={!!editor.member}
                      />
                    </label>
                    <label>
                      {t("Rol", "Role")}
                      <select
                        name="role"
                        defaultValue={editor.member?.role ?? "operator"}
                      >
                        {teamRoles.map((value) => (
                          <option key={value} value={value}>
                            {roleName(value)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!editor.member && (
                      <p>
                        {t(
                          "El usuario elegirá su contraseña al abrir la invitación.",
                          "The user will choose a password when opening the invitation.",
                        )}
                      </p>
                    )}
                    <div className="cp-actions">
                      <button className="cp-button cp-primary" disabled={busy}>
                        {editor.member
                          ? t("Guardar cambios", "Save changes")
                          : t("Crear invitación", "Create invitation")}
                      </button>
                      <button
                        type="button"
                        className="cp-button"
                        disabled={busy}
                        onClick={() => setEditor(undefined)}
                      >
                        {t("Cancelar", "Cancel")}
                      </button>
                    </div>
                  </form>
                </Panel>
              )}
              {confirm && (
                <section
                  className="team-note cp-flow"
                  aria-label={t(
                    "Confirmar desactivación",
                    "Confirm deactivation",
                  )}
                >
                  <strong>
                    {t("¿Desactivar a", "Deactivate")} {confirm.name}?
                  </strong>
                  <p>
                    {t(
                      "Se cerrarán sus sesiones y su acceso quedará suspendido hasta que lo actives de nuevo.",
                      "Their sessions will close and access will be suspended until reactivated.",
                    )}
                  </p>
                  <div className="cp-actions">
                    <button
                      type="button"
                      className="cp-button cp-primary"
                      disabled={busy}
                      onClick={() => changeStatus(confirm)}
                    >
                      {t("Desactivar usuario", "Deactivate user")}
                    </button>
                    <button
                      type="button"
                      className="cp-button"
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      {t("Cancelar", "Cancel")}
                    </button>
                  </div>
                </section>
              )}
              {invitation && (
                <section
                  className="team-note cp-flow"
                  aria-label={t("Invitación local", "Local invitation")}
                >
                  <p>{invitation.name}</p>
                  <a
                    className="cp-link"
                    href={invitation.link}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Abrir enlace de prueba", "Open test invitation link")}
                  </a>
                  <button
                    type="button"
                    className="cp-button"
                    onClick={() => setInvitation(undefined)}
                  >
                    {t("Ocultar", "Hide")}
                  </button>
                </section>
              )}
              <Panel
                icon={<PiUsers aria-hidden="true" />}
                title={t("Usuarios de mi empresa", "Company users")}
                action={
                  <button
                    type="button"
                    className="cp-button team-header-action"
                    disabled={busy}
                    onClick={() => {
                      setEditor({});
                      setConfirm(undefined);
                      setInvitation(undefined);
                    }}
                  >
                    <PiPlus aria-hidden="true" />
                    {t("Nuevo usuario", "New user")}
                  </button>
                }
              >
                {rows.length ? (
                  <div className="cp-scroll">
                    <table className="cp-table team-users">
                      <thead>
                        <tr>
                          {[
                            t("Usuario", "User"),
                            t("Rol", "Role"),
                            t("Correo", "Email"),
                            t("Último acceso", "Last access"),
                            t("Estado", "Status"),
                            t("Acciones", "Actions"),
                          ].map((heading) => (
                            <th key={heading} scope="col">
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((member) => (
                          <tr key={member.id}>
                            <td>
                              <div className="team-member">
                                <span aria-hidden="true">
                                  {member.name
                                    .split(/\s+/)
                                    .slice(0, 2)
                                    .map((part) => part[0])
                                    .join("")
                                    .toUpperCase()}
                                </span>
                                <div>
                                  <strong>{member.name}</strong>
                                  {member.primary && (
                                    <small>
                                      {t("Cuenta titular", "Primary account")}
                                    </small>
                                  )}
                                  {member.id === user?.id && (
                                    <small>
                                      {t("Tu cuenta", "Your account")}
                                    </small>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>
                              <span
                                className="cp-badge team-role"
                                data-role={member.role}
                              >
                                {roleName(member.role)}
                              </span>
                            </td>
                            <td>{member.email}</td>
                            <td>{date(member.lastAccess)}</td>
                            <td>
                              <span
                                className="cp-badge team-status"
                                data-status={member.status}
                              >
                                {statuses[member.status]}
                              </span>
                            </td>
                            <td>
                              {!member.primary && member.id !== user?.id ? (
                                <div className="cp-actions team-row-actions">
                                  <button
                                    type="button"
                                    className="cp-button"
                                    disabled={busy}
                                    onClick={() => {
                                      setEditor({ member });
                                      setConfirm(undefined);
                                      setInvitation(undefined);
                                    }}
                                  >
                                    <PiPencilSimple aria-hidden="true" />
                                    {t("Editar", "Edit")}
                                  </button>
                                  <button
                                    type="button"
                                    className="cp-button"
                                    disabled={busy}
                                    onClick={() => {
                                      setEditor(undefined);
                                      member.status === "inactive"
                                        ? changeStatus(member)
                                        : setConfirm(member);
                                    }}
                                  >
                                    {member.status === "inactive"
                                      ? t("Activar", "Activate")
                                      : t("Desactivar", "Deactivate")}
                                  </button>
                                  {member.status === "invited" && (
                                    <>
                                      <button
                                        type="button"
                                        className="cp-button"
                                        disabled={busy}
                                        onClick={() =>
                                          void perform(async () =>
                                            inviteMessage(
                                              (
                                                await apiRequest<{
                                                  delivery: string;
                                                }>(endpoint, {
                                                  action: "resend",
                                                  id: member.id,
                                                })
                                              ).delivery,
                                            ),
                                          )
                                        }
                                      >
                                        {t(
                                          "Reenviar invitación",
                                          "Resend invitation",
                                        )}
                                      </button>
                                      {workspace.localInvites && (
                                        <button
                                          type="button"
                                          className="cp-button"
                                          disabled={busy}
                                          onClick={() =>
                                            void perform(async () => {
                                              const { link } =
                                                await apiRequest<{
                                                  link: string;
                                                }>(endpoint, {
                                                  action: "local-link",
                                                  id: member.id,
                                                });
                                              setInvitation({
                                                link,
                                                name: member.name,
                                              });
                                              return undefined;
                                            })
                                          }
                                        >
                                          {t(
                                            "Ver invitación local",
                                            "View local invitation",
                                          )}
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>
                    {t(
                      "No hay usuarios para estos filtros.",
                      "No users match these filters.",
                    )}
                  </p>
                )}
              </Panel>
            </>
          )}
          {tab === "activity" && (
            <Panel
              icon={<PiClock aria-hidden="true" />}
              title={t("Bitácora de accesos", "Access log")}
              action={
                <button
                  type="button"
                  className="cp-button team-header-action"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      await reload();
                      return undefined;
                    })
                  }
                >
                  {t("Actualizar", "Refresh")}
                </button>
              }
            >
              {events.length ? (
                <div className="cp-scroll">
                  <table className="cp-table">
                    <thead>
                      <tr>
                        {[
                          t("Fecha", "Date"),
                          t("Usuario", "User"),
                          t("Evento", "Event"),
                          t("Afecta a", "Applies to"),
                        ].map((heading) => (
                          <th key={heading} scope="col">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {events.map((entry) => (
                        <tr key={entry.id}>
                          <td>{date(entry.at)}</td>
                          <td>{entry.actor}</td>
                          <td>{eventNames[entry.action]}</td>
                          <td>
                            {entry.target && entry.action === "permissions"
                              ? roleName(entry.target as TeamRole)
                              : entry.target || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  {t(
                    "No hay eventos para esta selección.",
                    "No events match this selection.",
                  )}
                </p>
              )}
            </Panel>
          )}
          {tab !== "activity" && (
            <div className="team-roles">
              <Panel
                icon={<PiIdentificationCard aria-hidden="true" />}
                title={t("Roles configurados", "Configured roles")}
              >
                <ul>
                  {teamRoles.map((value) => (
                    <li className="team-role-card" key={value}>
                      <div>
                        <span className="cp-badge team-role" data-role={value}>
                          {roleName(value)}
                        </span>
                        <small>
                          {
                            teamModules.filter(
                              (key) => workspace.rules[value][key] !== "none",
                            ).length
                          }{" "}
                          {t("módulos con acceso", "modules available")}
                        </small>
                      </div>
                      {value !== "administrator" && (
                        <button
                          type="button"
                          className="cp-button"
                          disabled={busy}
                          onClick={() => {
                            setChanges({
                              role: value,
                              permissions: { ...workspace.rules[value] },
                            });
                            setTab("roles");
                          }}
                        >
                          {t("Configurar", "Configure")}{" "}
                          <span className="sr-only">{roleName(value)}</span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <p>
                  {t(
                    "La administración del equipo queda reservada al rol Administrador.",
                    "Team management is reserved for administrators.",
                  )}
                </p>
              </Panel>
              <Panel
                icon={<PiShieldCheck aria-hidden="true" />}
                title={t("Matriz de permisos por módulo", "Permissions matrix")}
              >
                {tab === "roles" && changes && (
                  <form className="cp-form cp-flow" onSubmit={savePermissions}>
                    <h3>{roleName(changes.role)}</h3>
                    <div className="team-permission-editor">
                      {teamModules.map((value) => (
                        <label key={value}>
                          {moduleName(value)}
                          <select
                            value={changes.permissions[value]}
                            disabled={
                              value === "account" ||
                              value === "permissions" ||
                              busy
                            }
                            onChange={(event) =>
                              setChanges({
                                ...changes,
                                permissions: {
                                  ...changes.permissions,
                                  [value]: event.target.value as TeamLevel,
                                },
                              })
                            }
                          >
                            {teamLevels
                              .filter(
                                (level) =>
                                  changes.role !== "viewer" ||
                                  level !== "write" ||
                                  value === "account",
                              )
                              .map((level) => (
                                <option key={level} value={level}>
                                  {levelNames[level]}
                                </option>
                              ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <div className="cp-actions">
                      <button className="cp-button cp-primary" disabled={busy}>
                        {t("Guardar permisos", "Save permissions")}
                      </button>
                      <button
                        type="button"
                        className="cp-button"
                        disabled={busy}
                        onClick={() => setChanges(undefined)}
                      >
                        {t("Cancelar", "Cancel")}
                      </button>
                    </div>
                  </form>
                )}
                <div className="cp-scroll">
                  <table className="cp-table team-matrix">
                    <thead>
                      <tr>
                        <th scope="col">{t("Módulo", "Module")}</th>
                        {teamRoles.map((value) => (
                          <th key={value} scope="col">
                            {roleName(value)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {teamModules.map((module) => (
                        <tr key={module}>
                          <th scope="row">{moduleName(module)}</th>
                          {teamRoles.map((value) => {
                            const level = workspace.rules[value][module];
                            return (
                              <td key={value} data-level={level}>
                                {level === "write" && (
                                  <PiCheckCircle aria-hidden="true" />
                                )}
                                {levelNames[level]}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}
        </>
      )}
    </section>
  );
}
