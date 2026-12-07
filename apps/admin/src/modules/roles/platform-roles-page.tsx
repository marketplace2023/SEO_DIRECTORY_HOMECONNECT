import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiCheckCircle,
  PiClock,
  PiCopy,
  PiFunnel,
  PiKey,
  PiListChecks,
  PiPauseCircle,
  PiPlus,
  PiShieldCheck,
  PiSquaresFour,
  PiTrash,
  PiUsers,
} from "react-icons/pi";
import {
  platformModuleKeys,
  platformModules,
  platformPermissionCount,
  platformScopeSummary,
  type PlatformGrants,
  type PlatformModule,
  type PlatformRole,
  type PlatformRoleWorkspace,
} from "@/domain/platform-roles";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import "../operations/owner-directory.css";
import "./platform-roles.css";

const endpoint = "/api/admin/roles";
const tabs = [
  "Roles",
  "Matriz de permisos",
  "Permisos",
  "Bitácora de cambios",
] as const;
const labels = { read: "Consulta", write: "Gestión" } as const;
const eventLabels = {
  save: "Configuración",
  duplicate: "Duplicación",
  activate: "Activación",
  deactivate: "Desactivación",
  delete: "Eliminación",
  assign: "Asignación",
  invite: "Invitación",
  resend: "Reenvío",
};
const formatDate = new Intl.DateTimeFormat("es-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});
const fullGrants = Object.fromEntries(
  platformModuleKeys.map((key) => [
    key,
    key === "integrations" ? "read" : "write",
  ]),
) as PlatformGrants;

type RoleRow = Omit<PlatformRole, "updatedAt"> & {
  updatedAt?: string;
  count: number;
  scope: string;
  custom?: boolean;
  href?: string;
};
type Run = (body: Record<string, unknown>) => Promise<boolean>;

function RoleBadge({ active }: { active: boolean }) {
  return (
    <span className="adm-badge" data-status={active ? "ok" : "wait"}>
      {active ? "Activo" : "Inactivo"}
    </span>
  );
}

function RoleEditor({
  role,
  run,
  cancel,
  busy,
}: {
  role?: RoleRow;
  run: Run;
  cancel: () => void;
  busy: boolean;
}) {
  const [grants, setGrants] = useState<PlatformGrants>(role?.grants ?? {});
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run({
      action: "save",
      id: role?.id,
      name: fields.get("name"),
      description: fields.get("description"),
      grants,
    }).then((saved) => {
      if (saved) cancel();
    });
  }
  return (
    <AdminPanel
      title={role ? "Editar rol · " + role.name : "Nuevo rol"}
      icon={<PiKey />}
    >
      <form className="adm-form roles-editor" onSubmit={submit}>
        <label>
          Nombre del rol
          <input
            name="name"
            defaultValue={role?.name}
            required
            minLength={2}
            maxLength={100}
          />
        </label>
        <label>
          Tipo de usuario
          <input value="Interno · Equipo de plataforma" readOnly />
        </label>
        <label className="roles-wide">
          Descripción
          <textarea
            name="description"
            defaultValue={role?.description}
            maxLength={500}
          />
        </label>
        <div className="roles-wide roles-grants">
          {platformModuleKeys.map((key) => (
            <label key={key}>
              {platformModules[key]}
              <select
                value={grants[key] ?? ""}
                onChange={(event) => {
                  const value = event.target.value;
                  setGrants((current) => {
                    const next = { ...current };
                    if (value === "read" || value === "write")
                      next[key] = value;
                    else delete next[key];
                    return next;
                  });
                }}
              >
                <option value="">Sin acceso</option>
                <option value="read">Consulta</option>
                {key !== "integrations" && (
                  <option value="write">Gestión</option>
                )}
              </select>
            </label>
          ))}
        </div>
        <div className="adm-form-actions">
          <button type="submit" className="adm-button primary" disabled={busy}>
            {role ? "Guardar permisos" : "Crear rol"}
          </button>
          <button type="button" className="adm-button" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </form>
    </AdminPanel>
  );
}

function StaffEditor({
  workspace,
  role,
  run,
  invitation,
  busy,
}: {
  workspace: PlatformRoleWorkspace;
  role: RoleRow;
  run: Run;
  invitation?: string;
  busy: boolean;
}) {
  const [account, setAccount] = useState("");
  const [next, setNext] = useState(role.custom ? role.id : "");
  const available = new Set(workspace.roles.map((item) => item.id));
  const delegated = workspace.staff.filter((item) => !item.protected);
  return (
    <AdminPanel title="Asignaciones e invitaciones" icon={<PiUsers />}>
      {workspace.roles.length ? (
        <>
          <div className="roles-accounts">
            <form
              className="adm-form"
              onSubmit={(event) => {
                event.preventDefault();
                void run({
                  action: "assign",
                  accountId: account,
                  roleId: available.has(next) ? next : null,
                });
              }}
            >
              <label>
                Cuenta administrativa
                <select
                  required
                  value={account}
                  onChange={(event) => {
                    const id = event.target.value;
                    setAccount(id);
                    setNext(
                      delegated.find((item) => item.id === id)?.roleId ??
                        (role.custom ? role.id : ""),
                    );
                  }}
                >
                  <option value="">Selecciona una cuenta</option>
                  {delegated.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.email}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Rol asignado
                <select
                  value={available.has(next) ? next : ""}
                  onChange={(event) => setNext(event.target.value)}
                >
                  <option value="">Sin rol</option>
                  {workspace.roles.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {!item.active ? " · Inactivo" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="adm-form-actions">
                <button
                  className="adm-button primary"
                  disabled={busy || !account}
                >
                  Guardar asignación
                </button>
              </div>
            </form>
            <form
              className="adm-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                void run({
                  action: "invite",
                  name: fields.get("name"),
                  email: fields.get("email"),
                  roleId: fields.get("roleId"),
                }).then((saved) => {
                  if (saved) form.reset();
                });
              }}
            >
              <label>
                Nombre del miembro
                <input name="name" required minLength={2} maxLength={100} />
              </label>
              <label>
                Correo del miembro
                <input type="email" name="email" required maxLength={160} />
              </label>
              <label>
                Rol para la invitación
                <select
                  name="roleId"
                  defaultValue={role.custom ? role.id : ""}
                  required
                >
                  <option value="">Selecciona un rol</option>
                  {workspace.roles.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {!item.active ? " · Inactivo" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="adm-form-actions">
                <button className="adm-button primary" disabled={busy}>
                  Invitar miembro
                </button>
              </div>
            </form>
          </div>
          {invitation && (
            <p>
              <a
                href={invitation}
                className="text-link"
                target="_blank"
                rel="noreferrer"
              >
                Abrir invitación local
              </a>
            </p>
          )}
          <AdminTable
            headings={["Cuenta", "Rol asignado", "Acceso", "Acciones"]}
            empty="Aún no hay cuentas administrativas delegadas."
            rows={delegated.map((item) => {
              const assigned = workspace.roles.find(
                (entry) => entry.id === item.roleId,
              );
              return [
                <>
                  <b>{item.name}</b>
                  <small>{item.email}</small>
                </>,
                assigned?.name ?? "Sin rol",
                item.suspended
                  ? "Suspendida"
                  : item.invited
                    ? "Invitación pendiente"
                    : assigned?.active
                      ? "Habilitado"
                      : "Inhabilitado",
                <div className="adm-actions">
                  {item.invited && (
                    <>
                      <button
                        className="adm-button"
                        disabled={busy}
                        onClick={() =>
                          void run({ action: "resend", accountId: item.id })
                        }
                      >
                        Reenviar
                      </button>
                      {workspace.localInvites && (
                        <button
                          className="adm-button"
                          disabled={busy}
                          onClick={() =>
                            void run({
                              action: "invitation-link",
                              accountId: item.id,
                            })
                          }
                        >
                          Ver enlace local
                        </button>
                      )}
                    </>
                  )}
                </div>,
              ];
            })}
          />
        </>
      ) : (
        <p>Crea un rol personalizado para asignar accesos administrativos.</p>
      )}
    </AdminPanel>
  );
}

export function PlatformRolesPage() {
  const [workspace, setWorkspace] = useState<PlatformRoleWorkspace>();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Roles");
  const [selected, setSelected] = useState("system");
  const [editor, setEditor] = useState<"new" | RoleRow>();
  const [deleting, setDeleting] = useState("");
  const [filters, setFilters] = useState(false);
  const [scope, setScope] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [invitation, setInvitation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const data = await apiRequest<PlatformRoleWorkspace>(endpoint);
    setWorkspace(data);
  }
  useEffect(() => {
    void load().catch((cause: Error) => setError(cause.message));
  }, []);
  async function run(body: Record<string, unknown>) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    setInvitation("");
    try {
      const result = await apiRequest<{ link?: string; delivery?: string }>(
        endpoint,
        body,
      );
      if (result.link) setInvitation(result.link);
      else {
        await load();
        setNotice(
          result.delivery === "local"
            ? "Invitación guardada en el buzón local."
            : result.delivery === "failed"
              ? "La cuenta quedó registrada. Puedes reenviar la invitación."
              : result.delivery === "sent"
                ? "Invitación enviada."
                : "Cambios guardados.",
        );
      }
      return true;
    } catch (cause) {
      setError((cause as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!workspace)
    return error ? (
      <p role="alert">
        {error}{" "}
        <button
          className="adm-button"
          onClick={() =>
            void load()
              .then(() => setError(""))
              .catch((cause: Error) => setError(cause.message))
          }
        >
          Reintentar
        </button>
      </p>
    ) : (
      <p role="status">Cargando roles y permisos…</p>
    );

  const { externalCounts, staff } = workspace;
  const rows: RoleRow[] = [
    {
      id: "system",
      name: "Superadministrador",
      description:
        "Administra la plataforma, incluidas la política de acceso, la auditoría y la configuración.",
      count: staff.filter((item) => item.protected).length,
      scope: "Interno · Plataforma",
      active: true,
      grants: fullGrants,
    },
    ...workspace.roles
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
      .map((item) => ({
        ...item,
        custom: true,
        count: staff.filter((account) => account.roleId === item.id).length,
        scope: "Interno · Plataforma",
      })),
    {
      id: "seo-team",
      name: "Equipo SEO",
      description:
        "Accede a las fichas y funciones SEO autorizadas para cada cuenta.",
      count: externalCounts.seo,
      scope: "Equipo especializado",
      active: true,
      grants: {},
      href: linkTo("local-seo", { section: "team" }),
    },
    {
      id: "company-team",
      name: "Equipo de contratista",
      description:
        "Cada empresa asigna los roles y permisos de sus integrantes desde Usuarios y permisos de su portal.",
      count: externalCounts.team,
      scope: "Externo · Empresa",
      active: true,
      grants: {},
    },
    {
      id: "contractor",
      name: "Contratista",
      description:
        "Gestiona las oportunidades, los trabajos, la ficha y el equipo de su empresa.",
      count: externalCounts.contractor,
      scope: "Externo · Proveedor",
      active: true,
      grants: {},
      href: linkTo("profiles"),
    },
    {
      id: "owner",
      name: "Usuario final",
      description: "Gestiona sus solicitudes, proyectos y conversaciones.",
      count: externalCounts.owner,
      scope: "Externo · Propietario",
      active: true,
      grants: {},
      href: linkTo("users"),
    },
  ];
  const q = normalize(search);
  const matching = (value: string) => normalize(value).includes(q);
  const roleMatches = (row: RoleRow) =>
    (!scope || (scope === "custom" ? row.custom : !row.custom)) &&
    (!status || row.active === (status === "active")) &&
    matching(
      [
        row.name,
        row.scope,
        row.description,
        ...platformModuleKeys
          .filter((key) => row.grants[key])
          .map((key) => platformModules[key]),
      ].join(" "),
    );
  const visible = rows.filter(roleMatches);
  const selectedRole = rows.find((row) => row.id === selected) ?? rows[0];
  const matrixRows = visible.filter((row) => row.id === "system" || row.custom);
  const active = rows.filter((item) => item.active).length;
  const assigned = staff.filter((item) => !item.protected);
  const withRole = assigned.filter((item) =>
    workspace.roles.some(
      (role) =>
        role.active &&
        role.id === item.roleId &&
        platformScopeSummary(role.grants) > 0,
    ),
  );
  const coverage = assigned.length
    ? Math.round((100 * withRole.length) / assigned.length) + " %"
    : "—";
  const stats = [
    [PiUsers, rows.length, "Roles totales", "blue"],
    [PiCheckCircle, active, "Activos", "green"],
    [PiPauseCircle, rows.length - active, "Inactivos", "gold"],
    [PiSquaresFour, platformPermissionCount, "Permisos delegables", "purple"],
    [PiListChecks, coverage, "Equipo con acceso asignado", "green"],
  ] as const;
  const matrix = (
    <AdminPanel title="Matriz de permisos por rol" icon={<PiSquaresFour />}>
      <AdminTable
        headings={["Módulo", ...matrixRows.map((item) => item.name)]}
        empty="No hay roles administrativos para estos filtros."
        rows={
          matrixRows.length
            ? platformModuleKeys.map((key) => [
                <strong>{platformModules[key]}</strong>,
                ...matrixRows.map((role) => {
                  const grant = role.grants[key];
                  return (
                    <span
                      className="adm-badge"
                      data-status={
                        grant === "write" ? "ok" : grant ? "wait" : undefined
                      }
                    >
                      {grant ? labels[grant] : "—"}
                    </span>
                  );
                }),
              ])
            : []
        }
      />
    </AdminPanel>
  );

  function actionButton(label: string, icon: ReactNode, onClick: () => void) {
    return (
      <button
        type="button"
        className="adm-button"
        onClick={onClick}
        disabled={busy}
      >
        {icon}
        {label}
      </button>
    );
  }

  return (
    <div className="owner-admin platform-roles">
      <h1 className="owner-admin-title">
        <PiShieldCheck /> Roles y permisos
      </h1>
      <p className="owner-intro">
        Configura el acceso al panel, asigna roles al equipo y consulta el
        historial de cambios.
      </p>
      <div className="adm-metrics exec-metrics owner-metrics">
        {stats.map(([Icon, value, label, color]) => (
          <div className="adm-metric" key={label} data-color={color}>
            <Icon />
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="owner-toolbar">
        <nav className="owner-tabs" aria-label="Secciones de roles">
          {tabs.map((item) => (
            <button
              key={item}
              type="button"
              className="adm-button"
              aria-pressed={item === tab}
              onClick={() => {
                setTab(item);
                setSearch("");
              }}
            >
              {item === "Roles" ? "Roles (" + rows.length + ")" : item}
            </button>
          ))}
        </nav>
        <div className="owner-controls">
          <input
            type="search"
            aria-label="Buscar en roles y permisos"
            placeholder="Buscar rol o permiso…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {(tab === "Roles" || tab === "Matriz de permisos") && (
            <button
              type="button"
              className="adm-button"
              aria-expanded={filters}
              aria-controls="role-filters"
              onClick={() => setFilters(!filters)}
            >
              <PiFunnel /> Filtros
            </button>
          )}
        </div>
      </div>
      {(tab === "Roles" || tab === "Matriz de permisos") && (
        <div
          hidden={!filters}
          id="role-filters"
          className="adm-filters owner-filters"
        >
          <label>
            Estado
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </label>
          <label>
            Tipo de rol
            <select
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <option value="">Todos</option>
              <option value="custom">Personalizados</option>
              <option value="built-in">Del sistema</option>
            </select>
          </label>
          <button
            type="button"
            className="adm-button"
            onClick={() => {
              setScope("");
              setStatus("");
              setSearch("");
            }}
          >
            Limpiar filtros
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {editor && (
        <RoleEditor
          key={editor === "new" ? "new" : editor.id}
          role={editor === "new" ? undefined : editor}
          run={run}
          cancel={() => setEditor(undefined)}
          busy={busy}
        />
      )}
      {tab === "Roles" && (
        <>
          <div className="roles-grid">
            <AdminPanel
              title="Listado de roles"
              icon={<PiUsers />}
              action={actionButton("Nuevo rol", <PiPlus />, () =>
                setEditor("new"),
              )}
            >
              <AdminTable
                headings={[
                  "Rol",
                  "Tipo de usuario",
                  "Usuarios",
                  "Estado",
                  "Acciones",
                ]}
                empty="No hay roles para esta búsqueda."
                rows={visible.map((role) => [
                  <button
                    type="button"
                    className="roles-select"
                    aria-pressed={selectedRole.id === role.id}
                    onClick={() => {
                      setSelected(role.id);
                      setDeleting("");
                    }}
                  >
                    {role.name}
                  </button>,
                  role.scope,
                  role.count,
                  <RoleBadge active={role.active} />,
                  role.custom ? (
                    <div className="adm-actions">
                      {actionButton("Editar", <PiKey />, () => {
                        setSelected(role.id);
                        setEditor(role);
                      })}
                      {actionButton(
                        "Duplicar",
                        <PiCopy />,
                        () => void run({ action: "duplicate", id: role.id }),
                      )}
                    </div>
                  ) : (
                    <small>Del sistema</small>
                  ),
                ])}
              />
            </AdminPanel>
            {matrix}
            <AdminPanel title="Detalle del rol" icon={<PiShieldCheck />}>
              <div className="owner-detail-heading">
                <strong>{selectedRole.name}</strong>
                <RoleBadge active={selectedRole.active} />
              </div>
              <p>{selectedRole.description || "Sin descripción."}</p>
              <dl className="owner-detail">
                <dt>Usuarios asignados</dt>
                <dd>{selectedRole.count}</dd>
                <dt>Última actualización</dt>
                <dd>
                  {selectedRole.updatedAt
                    ? formatDate.format(new Date(selectedRole.updatedAt))
                    : "—"}
                </dd>
              </dl>
              {selectedRole.custom ? (
                <div className="adm-actions">
                  {actionButton(
                    selectedRole.active ? "Desactivar rol" : "Activar rol",
                    <PiPauseCircle />,
                    () =>
                      void run({
                        action: selectedRole.active ? "deactivate" : "activate",
                        id: selectedRole.id,
                      }),
                  )}
                  {actionButton("Eliminar rol", <PiTrash />, () =>
                    setDeleting(selectedRole.id),
                  )}
                </div>
              ) : (
                selectedRole.href && (
                  <a className="adm-button" href={selectedRole.href}>
                    Abrir módulo
                  </a>
                )
              )}
              {deleting === selectedRole.id && (
                <div className="roles-confirm">
                  <p>
                    {selectedRole.count
                      ? "Retira las asignaciones antes de eliminar este rol."
                      : "¿Eliminar de forma definitiva este rol?"}
                  </p>
                  <div className="adm-actions">
                    <button
                      type="button"
                      className="adm-button"
                      onClick={() => setDeleting("")}
                    >
                      Cancelar
                    </button>
                    {!selectedRole.count &&
                      actionButton(
                        "Confirmar eliminación",
                        <PiTrash />,
                        () =>
                          void run({
                            action: "delete",
                            id: selectedRole.id,
                          }).then((saved) => {
                            if (saved) {
                              setDeleting("");
                              setSelected("system");
                            }
                          }),
                      )}
                  </div>
                </div>
              )}
            </AdminPanel>
            <AdminPanel title="Permisos del rol" icon={<PiKey />}>
              {platformScopeSummary(selectedRole.grants) ? (
                <ul className="owner-activity">
                  {platformModuleKeys
                    .filter((key) => selectedRole.grants[key])
                    .map((key) => (
                      <li key={key}>
                        <PiCheckCircle aria-hidden />
                        <span>{platformModules[key]}</span>
                        <b>{labels[selectedRole.grants[key]!]}</b>
                      </li>
                    ))}
                </ul>
              ) : (
                <p>
                  {selectedRole.custom
                    ? "Este rol aún no tiene permisos."
                    : selectedRole.description}
                </p>
              )}
              {selectedRole.id === "system" && (
                <p>
                  También administra roles, seguridad global y configuración de
                  la plataforma.
                </p>
              )}
            </AdminPanel>
          </div>
          <StaffEditor
            key={selectedRole.id}
            workspace={workspace}
            role={selectedRole}
            run={run}
            busy={busy}
            invitation={invitation}
          />
        </>
      )}
      {tab === "Matriz de permisos" && matrix}
      {tab === "Permisos" && (
        <AdminPanel title="Permisos disponibles" icon={<PiKey />}>
          <AdminTable
            headings={["Módulo", "Permiso", "Alcance"]}
            empty="No hay permisos para esta búsqueda."
            rows={platformModuleKeys
              .flatMap((key: PlatformModule) => [
                [
                  platformModules[key],
                  "Consulta",
                  "Ver los registros autorizados del módulo.",
                ],
                ...(key === "integrations"
                  ? []
                  : [
                      [
                        platformModules[key],
                        "Gestión",
                        "Consultar y ejecutar acciones del módulo.",
                      ],
                    ]),
              ])
              .filter((row) => matching(row.join(" ")))}
          />
        </AdminPanel>
      )}
      {tab === "Bitácora de cambios" && (
        <AdminPanel title="Bitácora de cambios de acceso" icon={<PiClock />}>
          <AdminTable
            headings={["Fecha y hora", "Responsable", "Operación", "Detalle"]}
            empty="No hay cambios para esta búsqueda."
            rows={workspace.events
              .filter((item) =>
                matching(
                  [item.actor, eventLabels[item.action], item.detail].join(" "),
                ),
              )
              .map((item) => [
                formatDate.format(new Date(item.at)),
                item.actor,
                eventLabels[item.action],
                item.detail,
              ])}
          />
        </AdminPanel>
      )}
    </div>
  );
}
