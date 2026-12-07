import { useState } from "react";
import { useSectionFilter } from "@/components/ecosystem/section-filter";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { PiSealCheck } from "react-icons/pi";
import { CredentialFile } from "@/components/ecosystem/credential-file";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  Panel,
  Empty,
  EvidenceBadge,
  copy,
} from "@/components/ecosystem/primitives";

export function ReviewQueue({ language }: { language: Language }) {
  const { state, send } = useStore();
  const t = copy(language);
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState("");
  const pending = state.professionals.flatMap((p) =>
    p.credentials
      .filter((c) => c.status === "pending")
      .map((c) => ({ professional: p, credential: c })),
  );
  const filter = useSectionFilter(
    pending,
    ({ professional: p, credential: c }) => [
      p.name,
      p.fur,
      c.name[language],
      c.reference,
    ],
    t("Profesional o referencia", "Professional or reference"),
    language,
    {
      label: t("Credencial", "Credential"),
      value: (item) => item.credential.name[language],
    },
  );
  return (
    <Panel title={t("Revisión de credenciales", "Credential review")}>
      <p className="eco-note">
        {t(
          "La revisión es simulada y cambia los distintivos de las fichas de muestra. No verifica empresas reales.",
          "Reviews are simulated and update badges on sample profiles. They do not verify real businesses.",
        )}
      </p>
      {filter.controls}
      {error && <p role="alert">{error}</p>}
      {pending.length ? (
        filter.visible.map(({ professional, credential }) => (
          <form
            key={credential.id + ":" + (credential.details?.revision ?? "")}
            className="review-card"
            onSubmit={(event) => {
              event.preventDefault();
              if (reviewing) return;
              const form = event.currentTarget;
              const data = new FormData(form);
              const decision =
                (
                  (event.nativeEvent as SubmitEvent)
                    .submitter as HTMLButtonElement | null
                )?.value || "verified";
              const note = String(data.get("note")).trim();
              if (decision === "rejected" && !note) {
                (
                  form.elements.namedItem("note") as HTMLInputElement
                ).setCustomValidity(
                  t(
                    "Indica qué debe corregirse.",
                    "Explain what needs changing.",
                  ),
                );
                form.reportValidity();
                return;
              }
              setError("");
              setReviewing(credential.id);
              send(
                {
                  type: "review",
                  professionalId: professional.id,
                  credentialId: credential.id,
                  status: decision === "verified" ? "verified" : "rejected",
                  note,
                  revision: credential.details?.revision,
                },
                (saved) =>
                  void saved
                    .catch((cause: Error) => setError(cause.message))
                    .finally(() => setReviewing("")),
              );
            }}
          >
            <div className="review-card-head">
              <span className="record-symbol">
                <PiSealCheck />
              </span>
              <div>
                <h3>{professional.name}</h3>
                <p>
                  {credential.name[language]} · {credential.reference}
                </p>
              </div>
              <EvidenceBadge status="pending" language={language} />
            </div>
            {credential.details && (
              <div className="space-y-2">
                <p>
                  {credential.details.issuer} · {t("Emisión", "Issue date")}{" "}
                  {credential.details.issuedOn} · {t("Vencimiento", "Expiry")}{" "}
                  {credential.details.expiresOn}
                </p>
                <CredentialFile
                  key={credential.details.fileId}
                  id={credential.details.fileId}
                  title={credential.name[language]}
                  language={language}
                />
              </div>
            )}
            <Field label={t("Observación de la revisión", "Review note")}>
              <Input
                name="note"
                maxLength={500}
                onInput={(e) => e.currentTarget.setCustomValidity("")}
                placeholder={t(
                  "Usa solo información de demostración",
                  "Use demo information only",
                )}
              />
            </Field>
            <div className="eco-actions">
              <Button
                type="submit"
                name="decision"
                value="verified"
                disabled={Boolean(reviewing)}
                onClick={(e) => {
                  const form = e.currentTarget.form!;
                  (
                    form.elements.namedItem("note") as HTMLInputElement
                  ).setCustomValidity("");
                }}
              >
                {t("Aprobar en demo", "Approve in demo")}
              </Button>
              <Button
                variant="outline"
                type="submit"
                name="decision"
                value="rejected"
                disabled={Boolean(reviewing)}
              >
                {t("Solicitar cambios", "Request changes")}
              </Button>
            </div>
          </form>
        ))
      ) : (
        <Empty
          title={t(
            "No quedan credenciales pendientes",
            "No pending credentials",
          )}
          description={t(
            "Los profesionales pueden enviar nuevas referencias desde su ficha.",
            "Professionals can submit new references from their profile.",
          )}
        />
      )}
    </Panel>
  );
}
