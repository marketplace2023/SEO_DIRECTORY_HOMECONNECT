import { useAuth } from "@/auth/auth-provider";
import { AccountClosure } from "@/auth/account-closure";
import type { Language } from "@/domain/types";
import { Panel, copy } from "@/components/ecosystem/primitives";
import { Button } from "@/components/ui/button";
export function AccountPage({ language }: { language: Language }) {
  const { user, logout } = useAuth();
  const t = copy(language);
  return (
    <>
      <Panel title={t("Configuración", "Settings")}>
        <dl className="eco-definition">
          <div>
            <dt>Nombre</dt>
            <dd>{user?.name}</dd>
          </div>
          <div>
            <dt>Correo electrónico</dt>
            <dd>{user?.email}</dd>
          </div>
          <div>
            <dt>Tipo de cuenta</dt>
            <dd>Contratista</dd>
          </div>
          <div>
            <dt>Ficha vinculada</dt>
            <dd>{user?.professionalId}</dd>
          </div>
        </dl>
        <div className="eco-actions">
          <a className="text-link" href="#/workspace/contractor/support">
            {t("Ayuda y soporte", "Help and support")}
          </a>
          <Button
            variant="outline"
            onClick={() =>
              void logout().finally(() => {
                window.location.hash = "/login";
              })
            }
          >
            Cerrar sesión
          </Button>
        </div>
      </Panel>
      <AccountClosure language={language} />
    </>
  );
}
