import { useState, type FormEvent } from "react";
import { PiCalendar, PiNotePencil, PiTarget, PiUsers } from "react-icons/pi";
import {
  crmAccountTypes,
  crmChannels,
  crmOrigins,
  crmPriorities,
  crmStages,
  crmStatuses,
  type CrmAccount,
  type CrmFollowup,
  type CrmOpportunity,
  type CrmWorkspace,
} from "@/domain/admin-crm";
import { subscriptionDay } from "@/domain/subscriptions";
import { AdminPanel } from "../operations/admin-components";

export type CrmEditorState =
  | { kind: "profile" | "interaction" }
  | { kind: "opportunity"; row?: CrmOpportunity }
  | { kind: "followup"; row?: CrmFollowup };
export type CrmSave = (data: Record<string, unknown>) => Promise<string | null>;
export const options = (pairs: Record<string, string>) =>
  Object.entries(pairs).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));

const editorTitles = {
  profile: ["Ficha comercial", PiUsers],
  opportunity: ["Oportunidad comercial", PiTarget],
  followup: ["Programar seguimiento", PiCalendar],
  interaction: ["Registrar interacción", PiNotePencil],
} as const;

export function CrmEditor({
  editor,
  account,
  workspace,
  busy,
  save,
  close,
}: {
  editor: CrmEditorState;
  account?: CrmAccount;
  workspace: CrmWorkspace;
  busy: boolean;
  save: CrmSave;
  close: () => void;
}) {
  const [selected, setSelected] = useState(account?.id ?? "");
  const [title, Icon] = editorTitles[editor.kind];
  const possible = workspace.accounts.find(({ id }) => id === selected);
  const leads = workspace.leads.filter(
    (lead) =>
      lead.accountId === selected ||
      (possible?.professionalId &&
        lead.professionalId === possible.professionalId),
  );
  const staff = Object.fromEntries(
    workspace.staff.map(({ id, name }) => [id, name]),
  );
  const work = editor.kind === "followup" ? editor.row : undefined;
  const opportunity = editor.kind === "opportunity" ? editor.row : undefined;
  function assignment(defaultValue: string) {
    return (
      <label>
        Ejecutivo
        <select name="executive" defaultValue={defaultValue}>
          <option value="">Sin asignar</option>
          {options(staff)}
          {defaultValue && !Object.hasOwn(staff, defaultValue) && (
            <option value={defaultValue} disabled>
              Ejecutivo sin permisos
            </option>
          )}
        </select>
      </label>
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const payload = { ...values, action: editor.kind, accountId: selected };
    if (editor.kind === "profile") {
      Object.assign(payload, {
        id: account?.id,
        name: account?.linked ? account.name : values.name,
        type: account?.linked ? account.type : values.type,
      });
    } else if (editor.kind === "opportunity") {
      Object.assign(payload, {
        id: editor.row?.id,
        cents: Math.round(Number(values.amount) * 100),
      });
    } else if (editor.kind === "followup") {
      Object.assign(payload, { id: editor.row?.id });
    }
    if (await save(payload)) close();
  }
  return (
    <AdminPanel
      title={title}
      icon={<Icon />}
      action={
        <button className="adm-button" onClick={close}>
          Cancelar
        </button>
      }
    >
      <form className="crm-fields" onSubmit={submit}>
        {editor.kind !== "profile" && (
          <label>
            Cuenta
            <select
              required
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              disabled={!!account}
            >
              <option value="">Selecciona una cuenta</option>
              {workspace.accounts.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                  {row.sample ? " · Muestra" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {editor.kind === "profile" && (
          <>
            <label>
              Nombre de la cuenta
              <input
                name="name"
                required
                minLength={2}
                maxLength={150}
                readOnly={account?.linked}
                defaultValue={account?.name}
              />
            </label>
            <label>
              Tipo de cuenta
              <select
                name="type"
                disabled={account?.linked}
                defaultValue={account?.type ?? "partner"}
              >
                {options(
                  account?.linked
                    ? crmAccountTypes
                    : {
                        partner: crmAccountTypes.partner,
                        strategic: crmAccountTypes.strategic,
                      },
                )}
              </select>
            </label>
            <label>
              Oficio o segmento
              <input
                name="trade"
                maxLength={90}
                defaultValue={account?.trade}
              />
            </label>
            <label>
              Condado
              <input
                name="county"
                maxLength={90}
                defaultValue={account?.county}
              />
            </label>
            <label>
              Estado comercial
              <select name="status" defaultValue={account?.status ?? "active"}>
                {options(crmStatuses)}
              </select>
            </label>
            <label>
              Prioridad
              <select
                name="priority"
                defaultValue={account?.priority ?? "medium"}
              >
                {options(crmPriorities)}
              </select>
            </label>
            <label>
              Origen comercial
              <select name="origin" defaultValue={account?.origin ?? "direct"}>
                {options(crmOrigins)}
              </select>
            </label>
            {assignment(account?.executive ?? "")}
          </>
        )}
        {editor.kind === "opportunity" && (
          <>
            <label>
              Título de la oportunidad
              <input
                name="title"
                required
                minLength={2}
                maxLength={150}
                defaultValue={opportunity?.title}
              />
            </label>
            <label>
              Etapa
              <select name="stage" defaultValue={opportunity?.stage ?? "new"}>
                {options(crmStages)}
              </select>
            </label>
            <label>
              Valor potencial (USD)
              <input
                name="amount"
                type="number"
                required
                min="0"
                max="1000000000"
                step="0.01"
                defaultValue={(opportunity?.cents ?? 0) / 100}
              />
            </label>
            <label className="crm-wide">
              Solicitud vinculada
              <select
                key={selected}
                name="leadId"
                defaultValue={opportunity?.leadId ?? ""}
              >
                <option value="">Sin vincular</option>
                {leads.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.title}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {editor.kind === "followup" && (
          <>
            <label>
              Asunto del seguimiento
              <input
                name="title"
                required
                minLength={2}
                maxLength={150}
                defaultValue={work?.title}
              />
            </label>
            <label>
              Tipo de seguimiento
              <select name="kind" defaultValue={work?.kind ?? "call"}>
                {options(crmChannels)}
              </select>
            </label>
            <label>
              Vencimiento
              <input
                type="date"
                name="due"
                required
                defaultValue={work?.due ?? subscriptionDay()}
              />
            </label>
            {assignment(work?.executive ?? account?.executive ?? "")}
          </>
        )}
        {editor.kind === "interaction" && (
          <>
            <label>
              Tipo de interacción
              <select name="kind" defaultValue="note">
                {options(crmChannels)}
              </select>
            </label>
            <label className="crm-wide">
              Detalle de la interacción
              <textarea
                name="note"
                required
                minLength={3}
                maxLength={1200}
                rows={3}
              />
            </label>
          </>
        )}
        <button className="adm-button primary" disabled={busy}>
          Guardar{" "}
          {editor.kind === "profile"
            ? "cuenta"
            : editor.kind === "opportunity"
              ? "oportunidad"
              : editor.kind === "followup"
                ? "seguimiento"
                : "interacción"}
        </button>
      </form>
    </AdminPanel>
  );
}
