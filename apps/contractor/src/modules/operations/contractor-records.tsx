import { useAuth } from "@/auth/auth-provider";
import { Empty, Panel, copy } from "@/components/ecosystem/primitives";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { isGuestOwner } from "@/domain/guest-quotes";
import { contractorPipeline } from "./contractor-pipeline";

const base = "#/workspace/contractor";

export function ContractorRecords({ language }: { language: Language }) {
  const { state, professionalId } = useStore();
  const t = copy(language);
  const { projects } = contractorPipeline(state, professionalId);
  const contact = (ownerId: string) =>
    base + "/messages?" + new URLSearchParams({ owner: ownerId });

  const clients = new Map<string, typeof projects>();
  for (const project of projects) {
    const request = state.requests.find((r) => r.id === project.requestId);
    if (!request) continue;
    const entries = clients.get(request.ownerId) ?? [];
    entries.push(project);
    clients.set(request.ownerId, entries);
  }
  return (
    <Panel title={t("Clientes", "Clients")}>
      {clients.size ? (
        Array.from(clients, ([ownerId, entries]) => {
          const name = state.messages.find(
            (m) =>
              m.professionalId === professionalId &&
              m.ownerId === ownerId &&
              m.ownerName,
          )?.ownerName;
          return (
            <article className="eco-record" key={ownerId}>
              <div>
                <h3>
                  {name ||
                    (ownerId === "demo-owner"
                      ? "Carolina Mendoza"
                      : t("Cliente", "Client"))}
                </h3>
                <ul>
                  {entries.map((project) => (
                    <li key={project.id}>
                      <a
                        className="text-link"
                        href={
                          base + "/projects/" + encodeURIComponent(project.id)
                        }
                      >
                        {project.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
              {!isGuestOwner(ownerId) && (
                <a className="text-link" href={contact(ownerId)}>
                  {t("Conversar", "Message")}
                </a>
              )}
            </article>
          );
        })
      ) : (
        <Empty
          title={t(
            "Los clientes con proyectos asignados aparecerán aquí.",
            "Clients with assigned projects will appear here.",
          )}
        />
      )}
    </Panel>
  );
}

export function ContractorAccess({ language }: { language: Language }) {
  const { user } = useAuth();
  const t = copy(language);
  return (
    <Panel title={t("Usuarios y permisos", "Users and permissions")}>
      <dl className="eco-definition">
        <div>
          <dt>{t("Usuario de la cuenta", "Account user")}</dt>
          <dd>
            {user?.name} · {user?.email}
          </dd>
        </div>
        <div>
          <dt>{t("Rol", "Role")}</dt>
          <dd>{t("Contratista", "Contractor")}</dd>
        </div>
        <div>
          <dt>{t("Perfil vinculado", "Linked profile")}</dt>
          <dd>{user?.professionalId}</dd>
        </div>
      </dl>
    </Panel>
  );
}
