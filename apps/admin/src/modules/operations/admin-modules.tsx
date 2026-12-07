import { useState, type ReactNode } from "react";
import {
  PiGear,
  PiUsers,
  PiMapPin,
  PiCreditCard,
  PiStack,
  PiShieldCheck,
} from "react-icons/pi";
import { categories, categoryName } from "@/data/catalog";
import { usCities, usCounties } from "@/data/us-areas";
import { AccountSecurity } from "@/components/ecosystem/account-security";
import {
  suspendedNow,
  type ManagedAccount,
} from "@/domain/admin-operations";
import { useStore } from "@/domain/store";
import { projectProgress } from "@/domain/project-tracking";
import { normalize, type Language, money } from "@/domain/types";
import { AdminPanel, AdminTable, linkTo } from "./admin-components";
import { operationsEndpoint, useAdminOperations } from "./admin-provider";
import { AdminOwnerDirectory } from "./owner-directory";
import { AdminContractorDirectory } from "./contractor-directory";

const dateLabel = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("es", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(value))
    : "—";
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(
    new Date(),
  );
const label = (value: string, input: ReactNode) => (
  <label>
    {value}
    {input}
  </label>
);
const checked = (data: FormData, field: string) => data.has(field);
const val = (data: FormData, field: string) =>
  String(data.get(field) ?? "").trim();
const term = (field: string, query: string) =>
  normalize(field).includes(normalize(query));
function Form({
  submit,
  reset,
  body,
  children,
  onSuccess,
}: {
  submit: string;
  reset?: () => void;
  body: (fields: FormData) => Record<string, unknown>;
  children?: ReactNode;
  onSuccess?: (result: { delivery?: string; link?: string }) => void;
}) {
  const { mutate } = useAdminOperations();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  return (
    <form
      className="adm-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        setBusy(true);
        setError("");
        setNotice("");
        const fields = new FormData(form);
        void mutate(body(fields))
          .then((result) => {
            setNotice(
              result.delivery === "local"
                ? "Invitación generada en el buzón local."
                : result.delivery === "failed"
                  ? "La invitación se guardó. Reintenta el envío."
                  : result.delivery === "sent"
                    ? "Invitación enviada."
                    : "Cambios guardados.",
            );
            onSuccess?.(result);
          })
          .catch((cause: Error) => setError(cause.message))
          .finally(() => setBusy(false));
      }}
    >
      {children}
      <div className="adm-form-actions">
        <button className="adm-button primary" disabled={busy}>
          {submit}
        </button>
        {reset && (
          <button
            type="button"
            className="adm-button"
            disabled={busy}
            onClick={reset}
          >
            Cancelar
          </button>
        )}
      </div>
      {notice && (
        <p role="status" className="adm-form-actions">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="adm-form-actions">
          {error}
        </p>
      )}
    </form>
  );
}
function Search({
  value,
  onChange,
  caption = "Buscar registros",
}: {
  value: string;
  onChange: (value: string) => void;
  caption?: string;
}) {
  return label(
    caption,
    <input
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />,
  );
}
export function AdminAccounts({
  role,
  initialQuery = "",
  initialStatus = "",
  startInvitation = false,
}: {
  role: "owner" | "contractor";
  initialQuery?: string;
  initialStatus?: string;
  startInvitation?: boolean;
}) {
  const { data, mutate } = useAdminOperations();
  const [editing, setEditing] = useState<
    | {
        action: "invite" | "edit-account" | "suspend";
        row?: ManagedAccount;
      }
    | undefined
  >(() => (startInvitation ? { action: "invite" } : undefined));
  const [county, setCounty] = useState("gwinnett"),
    [link, setLink] = useState(""),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  function run(action: string, id: string) {
    setBusy(true);
    setNotice("");
    setError("");
    setLink("");
    void mutate({ action, id })
      .then((result) => {
        if (result.link) setLink(result.link);
        else
          setNotice(
            result.delivery === "failed"
              ? "El correo no se pudo enviar."
              : "Acción aplicada.",
          );
      })
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setBusy(false));
  }
  function actions(row: ManagedAccount) {
    return (
      <div className="adm-actions">
        <button
          className="adm-button"
          onClick={() => setEditing({ action: "edit-account", row })}
        >
          Editar
        </button>
        {suspendedNow(row.suspension) ? (
          <button
            className="adm-button"
            disabled={busy}
            onClick={() => run("resume", row.id)}
          >
            Reactivar
          </button>
        ) : (
          <button
            className="adm-button"
            onClick={() => setEditing({ action: "suspend", row })}
          >
            Suspender
          </button>
        )}
        {row.invited && !suspendedNow(row.suspension) && (
          <>
            <button
              className="adm-button"
              disabled={busy}
              onClick={() => run("resend", row.id)}
            >
              Reenviar
            </button>
            {data?.localInvites && (
              <button
                className="adm-button"
                disabled={busy}
                onClick={() => run("invitation-link", row.id)}
              >
                Ver enlace local
              </button>
            )}
          </>
        )}
      </div>
    );
  }
  const accountForm = (
    <>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {link && (
        <a href={link} target="_blank" rel="noreferrer">
          Abrir invitación de prueba
        </a>
      )}
      {editing && (
        <Form
          key={editing.action + (editing.row?.id ?? "")}
          submit={
            editing.action === "invite"
              ? "Crear invitación"
              : editing.action === "suspend"
                ? "Confirmar suspensión"
                : role === "owner"
                  ? "Guardar cambios"
                  : "Guardar nombre"
          }
          reset={() => setEditing(undefined)}
          onSuccess={(result) => {
            setEditing(undefined);
            setNotice(
              result.delivery === "local"
                ? "Invitación local creada."
                : result.delivery === "failed"
                  ? "Cuenta creada. Puedes reenviar la invitación."
                  : "Acción aplicada.",
            );
          }}
          body={(form) =>
            editing.action === "invite"
              ? {
                  action: "invite",
                  role,
                  county,
                  name: val(form, "name"),
                  email: val(form, "email"),
                  categoryId: val(form, "category") || undefined,
                  cityId: val(form, "city") || undefined,
                }
              : editing.action === "suspend"
                ? {
                    action: "suspend",
                    id: editing.row?.id,
                    reason: val(form, "reason"),
                    until: val(form, "until") || undefined,
                  }
                : {
                    action: "edit-account",
                    id: editing.row?.id,
                    name: val(form, "name"),
                    ...(role === "owner"
                      ? { phone: val(form, "phone"), area: val(form, "area") }
                      : {}),
                  }
          }
        >
          {editing.action === "suspend" ? (
            <>
              {label(
                "Motivo de suspensión",
                <textarea
                  name="reason"
                  required
                  minLength={8}
                  maxLength={500}
                />,
              )}
              {label(
                "Suspender hasta (opcional)",
                <input name="until" type="date" />,
              )}
              <p>Una suspensión sin fecha requiere reactivación manual.</p>
            </>
          ) : (
            <>
              {label(
                "Nombre completo",
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={110}
                  defaultValue={editing.row?.name}
                />,
              )}
              {role === "owner" && editing.action === "edit-account" && (
                <>
                  {label(
                    "Teléfono",
                    <input
                      type="tel"
                      name="phone"
                      defaultValue={editing.row?.phone}
                      maxLength={32}
                    />,
                  )}
                  {label(
                    "Ciudad o ZIP",
                    <input
                      name="area"
                      defaultValue={editing.row?.area}
                      maxLength={160}
                    />,
                  )}
                </>
              )}
              {editing.action === "invite" && (
                <>
                  {label(
                    "Correo electrónico",
                    <input
                      type="email"
                      name="email"
                      required
                      maxLength={160}
                    />,
                  )}
                  {label(
                    "Condado",
                    <select
                      value={county}
                      onChange={(event) => setCounty(event.target.value)}
                    >
                      {usCounties.map(([id, title]) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                    </select>,
                  )}
                  {role === "contractor" && (
                    <>
                      {label(
                        "Ciudad",
                        <select name="city" key={county} required>
                          {usCities
                            .filter((item) => item[4] === county)
                            .map(([id, title]) => (
                              <option key={id} value={id}>
                                {title}
                              </option>
                            ))}
                        </select>,
                      )}
                      {label(
                        "Oficio",
                        <select name="category" required>
                          {categories.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name.es}
                            </option>
                          ))}
                        </select>,
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </Form>
      )}
    </>
  );
  const invite = () => setEditing({ action: "invite" });
  if (role === "owner") {
    return (
      <AdminOwnerDirectory
        initialQuery={initialQuery}
        onInvite={invite}
        actions={actions}
        edit={(row) => setEditing({ action: "edit-account", row })}
        form={accountForm}
        formTitle={
          editing &&
          (editing.action === "invite"
            ? "Invitar usuario"
            : editing.action === "suspend"
              ? "Suspender a " + editing.row?.name
              : "Editar a " + editing.row?.name)
        }
      />
    );
  }
  return (
    <AdminContractorDirectory
      initialQuery={initialQuery}
      incidents={initialStatus === "suspended"}
      onInvite={invite}
      actions={actions}
      form={accountForm}
      formTitle={
        editing &&
        (editing.action === "invite"
          ? "Invitar contratista"
          : editing.action === "suspend"
            ? "Suspender a " + editing.row?.name
            : "Editar cuenta de " + editing.row?.name)
      }
    />
  );
}
export function AdminActiveProjects() {
  const { state } = useStore();
  const [query, setQuery] = useState("");
  const projects = state.projects.filter(
    (project) => project.status === "active" && term(project.title, query),
  );
  return (
    <AdminPanel
      title="Proyectos activos"
      icon={<PiStack />}
      action={<a href={linkTo("leads")}>Ver solicitudes</a>}
    >
      <div className="adm-filters">
        <Search caption="Buscar proyecto" value={query} onChange={setQuery} />
      </div>
      <AdminTable
        headings={["Proyecto", "Contratista", "Avance", "Solicitud de origen"]}
        empty="No hay proyectos activos para esta búsqueda."
        rows={projects.map((project) => [
          <strong>{project.title}</strong>,
          state.professionals.find(
            (person) => person.id === project.professionalId,
          )?.name ?? "—",
          projectProgress(project) + "%",
          <a href={linkTo("leads", { q: project.requestId })}>
            Abrir solicitud
          </a>,
        ])}
      />
    </AdminPanel>
  );
}

export function AdminSecurity({ language }: { language: Language }) {
  const { data, changeSecurity } = useAdminOperations();
  return (
    data && (
      <AccountSecurity
        initial={data.security}
        language={language}
        timeZone="America/New_York"
        onChange={changeSecurity}
        endpoint={operationsEndpoint}
      />
    )
  );
}
export function AdminPlatformSettings() {
  const { data } = useAdminOperations();
  return (
    <AdminPanel title="Distribución anticipada VIP" icon={<PiGear />}>
      <p>
        Define cuánto tiempo tienen los contratistas VIP para ver las
        solicitudes generales nuevas antes de su apertura.
      </p>
      <Form
        submit="Guardar política VIP"
        body={(form) => ({
          action: "platform-settings",
          vipMinutes: Number(val(form, "minutes")),
        })}
      >
        {label(
          "Minutos de acceso anticipado",
          <input
            name="minutes"
            type="number"
            required
            min={0}
            max={1440}
            step={1}
            defaultValue={data?.vipMinutes ?? 5}
          />,
        )}
      </Form>
    </AdminPanel>
  );
}
export function AdminGbpAlerts() {
  const { data } = useAdminOperations();
  const { state } = useStore();
  const issues = {
    authorization: "Volver a autorizar",
    location: "Revisar ubicación vinculada",
    maps: "Revisar enlace de Google Maps",
  };
  const alerts = data?.googleAlerts ?? [];
  return (
    <AdminPanel title="Alertas de Google Business Profile" icon={<PiMapPin />}>
      <AdminTable
        headings={["Contratista", "Alerta", "Última comprobación"]}
        empty="No hay alertas de Google Business Profile."
        rows={(!alerts.length && data?.sampleWorkspace ? [[
          "Construcciones Ruiz · muestra", "Ejemplo de enlace que requiere revisión", "Simulación",
        ]] : alerts.map((row) => {
          const account = data?.accounts.find(
            (item) => item.id === row.accountId,
          );
          const professional = state.professionals.find(
            (item) => item.id === account?.professionalId,
          );
          return [
            professional?.name ?? account?.name ?? "Cuenta sin ficha",
            issues[row.issue],
            dateLabel(row.checkedAt),
          ];
        }))}
      />
    </AdminPanel>
  );
}
export function AdminAudit() {
  const { data } = useAdminOperations();
  const [query, setQuery] = useState("");
  const actions: Record<string, string> = {
    invite: "Invitación",
    "edit-account": "Edición de cuenta",
    "edit-contractor-profile": "Edición de ficha comercial",
    suspend: "Suspensión",
    resume: "Reactivación",
    resend: "Reenvío",
    "invitation-link": "Consulta de invitación local",
    "assign-lead": "Distribución de solicitud",
    plan: "Gestión de plan",
    "delete-plan": "Eliminación de plan",
    subscription: "Asignación de suscripción",
    "end-subscription": "Fin de suscripción",
    "set-subscription-status": "Cambio de estado de suscripción",
    payment: "Ingreso SaaS",
    ad: "Campaña publicitaria",
    zip: "Configuración ZIP",
    "zip-import": "Importación ZIP",
    "coverage-zone": "Edición de zona",
    "coverage-zone-delete": "Eliminación de zona",
    "coverage-city": "Edición de ciudad",
    "coverage-assign": "Asignación de cobertura",
    "platform-settings": "Política VIP",
    "configure-platform": "Configuración de la plataforma",
    "resolve-report": "Resolución de denuncia",
  };
  return (
    <AdminPanel
      title="Historial de operaciones administrativas"
      icon={<PiShieldCheck />}
    >
      <div className="adm-filters">
        <Search
          caption="Buscar acción, responsable o detalle"
          value={query}
          onChange={setQuery}
        />
        <strong>
          Bajas definitivas registradas · {data?.closedCount ?? "—"}
        </strong>
      </div>
      <AdminTable
        headings={["Fecha", "Responsable", "Operación", "Detalle"]}
        empty="No hay operaciones para esta búsqueda."
        rows={(data?.events ?? [])
          .filter((row) =>
            term([row.actor, actions[row.action], row.detail].join(" "), query),
          )
          .map((row) => [
            new Date(row.at).toLocaleString("es"),
            row.actor,
            actions[row.action] || row.action,
            row.detail,
          ])}
      />
    </AdminPanel>
  );
}
