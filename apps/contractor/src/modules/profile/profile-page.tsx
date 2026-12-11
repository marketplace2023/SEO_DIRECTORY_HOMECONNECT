import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { useState, type FormEvent } from "react";
import { publicCategories, categoryName, services, subcategories } from "@/data/catalog";
import { CoverageCityPicker } from "@/components/coverage-city-picker";
import { coverageCityId, namesOfServiceCities } from "@/domain/service-cities";
import { professionalSubcategories } from "@/domain/professional-specialties";
import { normalize } from "@/domain/types";
import { cityLocation } from "@/domain/geography";
import { emptyProfileDetails, profileDetails } from "@/domain/public-profile";
import { PublicProfileDashboard } from "./public-profile-dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  isPublicWebUrl,
  socialLinksSchema,
  socialPlatforms,
  type SocialLinks,
} from "@/domain/social-links";
import {
  Field,
  Panel,
  copy,
} from "@/components/ecosystem/primitives";

export function ProfileEditor({ language }: { language: Language }) {
  const { state, professionalId, send } = useStore();
  const t = copy(language);
  const person = state.professionals.find((p) => p.id === professionalId)!;
  const [mapMode, setMapMode] = useState(
    person.location?.precision === "public"
      ? "public"
      : person.location === null
        ? "hidden"
        : "city",
  );
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [categoryId, setCategoryId] = useState(person.categoryId);
  const [secondaryCategoryIds, setSecondaryCategoryIds] = useState(person.secondaryCategoryIds ?? []);
  const [subcategoryIds, setSubcategoryIds] = useState(() => professionalSubcategories(person));
  const [serviceIds, setServiceIds] = useState(person.serviceIds);
  const [coverageInput, setCoverageInput] = useState(person.coverage.join(", "));
  const [coverageCityIds, setCoverageCityIds] = useState(() => person.coverageCityIds ??
    person.coverage.flatMap((city) => coverageCityId(city, person.country, person.region) ?? []));
  const [draft, setDraft] = useState<Partial<typeof person>>({});
  const [locationError, setLocationError] = useState("");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const city = String(data.get("city")).trim();
    const bio = String(data.get("bio")).trim();
    const coverage = [
      ...new Set(
        String(data.get("coverage"))
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
    if (!name || !city || !bio) return;
    if (!serviceIds.length) {
      setLocationError(
        t("Selecciona al menos un servicio.", "Select at least one service."),
      );
      document
        .getElementById("profile-services")
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    const profile = profileDetails.safeParse(
      Object.fromEntries(
        ["hours", "email", "phone", "photoId", "coverId"].map((key) => [
          key,
          String(data.get(key) ?? "").trim(),
        ]),
      ),
    );
    if (!profile.success) {
      setLocationError(
        t(
          "Verifica el correo y el teléfono público.",
          "Check the public email and phone number.",
        ),
      );
      return;
    }
    const socialLinks: SocialLinks = {
      ...person.socialLinks,
      ...Object.fromEntries(
        socialPlatforms.map(([key]) => [
          key,
          String(data.get(key) ?? "").trim(),
        ]),
      ),
    };
    if (!socialLinksSchema.safeParse(socialLinks).success) {
      setLocationError(
        t(
          "Revisa los enlaces públicos y el número de WhatsApp.",
          "Check your public links and WhatsApp number.",
        ),
      );
      return;
    }
    const manual = data.get("mapMode") === "public";
    const latitude = Number(data.get("latitude")),
      longitude = Number(data.get("longitude"));
    if (
      manual &&
      (!String(data.get("latitude")).trim() ||
        !String(data.get("longitude")).trim() ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180 ||
        (!data.get("publicLocation") &&
          !(
            person.location?.precision === "public" &&
            person.location.latitude === latitude &&
            person.location.longitude === longitude
          )))
    ) {
      setLocationError(
        t(
          "Revisa las coordenadas y autoriza su publicación.",
          "Check the coordinates and authorize publication.",
        ),
      );
      return;
    }
    setLocationError("");
    const location =
      data.get("mapMode") === "hidden"
        ? null
        : manual
          ? { latitude, longitude, precision: "public" as const }
          : cityLocation(city, person.region, person.country);
    setSaving(true);
    send(
      {
        type: "profile",
        name,
        city,
        bio,
        coverage,
        coverageCityIds,
        language,
        location,
        socialLinks,
        publicProfile: profile.data,
        years: Number(data.get("years")),
        categoryId,
        secondaryCategoryIds,
        subcategoryIds,
        serviceIds,
      },
      (pending) =>
        void pending
          .then(() => {
            setSaved(true);
            setDraft({});
          })
          .catch(() =>
            setLocationError(
              t(
                "No se guardaron los cambios. Revisa los datos o vuelve a intentarlo.",
                "Changes could not be saved. Check the information or try again.",
              ),
            ),
          )
          .finally(() => setSaving(false)),
    );
  };
  const details = person.publicProfile ?? emptyProfileDetails;
  const chosenCategories = [categoryId, ...secondaryCategoryIds];
  const choices = services.filter((service) => chosenCategories.includes(service.categoryId));
  const areas = subcategories.filter((area) => chosenCategories.includes(area.categoryId));
  const chosenCities = coverageInput.split(",").map((city) => city.trim()).filter(Boolean);
  const updateCoverage = (value: string) => {
    setCoverageInput(value);
    setDraft((current) => ({ ...current, coverage: value.split(",").map((city) => city.trim()).filter(Boolean) }));
    setSaved(false);
  };
  const changeCities = (ids: string[]) => {
    const former = namesOfServiceCities(coverageCityIds).map(normalize);
    const retained = chosenCities.filter((city) => !former.includes(normalize(city)));
    setCoverageCityIds(ids);
    updateCoverage([...new Set([...retained, ...namesOfServiceCities(ids)])].join(", "));
  };
  function previewChanged(form: HTMLFormElement) {
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    setSaved(false);
    setDraft({
      name: field("name"),
      bio: { ...person.bio, [language]: field("bio") },
      coverage: field("coverage")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      publicProfile: {
        phone: field("phone"),
        email: field("email"),
        hours: field("hours"),
        photoId: field("photoId"),
        coverId: field("coverId"),
      },
      socialLinks: {
        ...person.socialLinks,
        whatsapp: field("whatsapp"),
        website: field("website"),
      },
    });
  }
  return (
    <PublicProfileDashboard
      person={person}
      preview={{ ...person, ...draft, categoryId, secondaryCategoryIds, subcategoryIds, serviceIds }}
      language={language}
      saving={saving}
      serviceEditor={
        <div id="profile-services" className="cp-flow">
          <label>
            {t("Categoría principal", "Primary category")}
            <select
              form="public-profile-editor"
              value={categoryId}
              onChange={(event) => {
                const next = event.currentTarget.value;
                setSecondaryCategoryIds((current) => [...current.filter((id) => id !== next), categoryId]);
                setCategoryId(next);
                setSaved(false);
              }}
            >
              {publicCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name[language]}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>{t("Profesiones secundarias", "Secondary professions")} ({secondaryCategoryIds.length})</summary>
            <div className="pp-services">
              {publicCategories.filter(({ id }) => id !== categoryId).map((category) => (
                <label key={category.id}>
                  <input type="checkbox" checked={secondaryCategoryIds.includes(category.id)}
                    onChange={(event) => {
                      const id = category.id;
                      if (event.currentTarget.checked) setSecondaryCategoryIds([...secondaryCategoryIds, id]);
                      else {
                        setSecondaryCategoryIds(secondaryCategoryIds.filter((current) => current !== id));
                        setServiceIds(serviceIds.filter((current) => !services.some((service) => service.id === current && service.categoryId === id)));
                        setSubcategoryIds(subcategoryIds.filter((current) => !subcategories.some((area) => area.id === current && area.categoryId === id)));
                      }
                      setSaved(false);
                    }} />
                  {category.name[language]}
                </label>
              ))}
            </div>
          </details>
          <fieldset className="pp-services">
            <legend>{t("Subcategorías profesionales", "Professional subcategories")}</legend>
            {areas.map((area) => (
              <label key={area.id}>
                <input type="checkbox" checked={subcategoryIds.includes(area.id)}
                  onChange={(event) => {
                    setSubcategoryIds(event.currentTarget.checked ? [...subcategoryIds, area.id] : subcategoryIds.filter((id) => id !== area.id));
                    setSaved(false);
                  }} />
                {area.name[language]}
              </label>
            ))}
          </fieldset>
          <div className="pp-services">
            {choices.map((service) => (
              <label key={service.id}>
                <input
                  type="checkbox"
                  checked={serviceIds.includes(service.id)}
                  onChange={(event) => {
                    setServiceIds(
                      event.currentTarget.checked
                        ? [...serviceIds, service.id]
                        : serviceIds.filter((id) => id !== service.id),
                    );
                    setSaved(false);
                  }}
                />{" "}
                {service.name[language]}
              </label>
            ))}
          </div>
        </div>
      }
      coverageEditor={
        <div id="public-map-fields" className="cp-flow pp-map-fields">
          <Field label={t("Tipo de ubicación", "Location type")}>
            <select
              name="mapMode"
              form="public-profile-editor"
              value={mapMode}
              onChange={(event) => {
                setMapMode(event.target.value);
                setSaved(false);
              }}
            >
              <option value="city">
                {t("Centro aproximado de la ciudad", "Approximate city center")}
              </option>
              <option value="public">
                {t("Punto público autorizado", "Authorized public point")}
              </option>
              <option value="hidden">
                {t("Sin marcador público", "No public marker")}
              </option>
            </select>
          </Field>
          {mapMode === "public" && (
            <>
              <Field label={t("Latitud pública", "Public latitude")}>
                <Input
                  form="public-profile-editor"
                  type="number"
                  name="latitude"
                  step="any"
                  min={-90}
                  max={90}
                  defaultValue={person.location?.latitude ?? ""}
                />
              </Field>
              <Field label={t("Longitud pública", "Public longitude")}>
                <Input
                  form="public-profile-editor"
                  type="number"
                  name="longitude"
                  step="any"
                  min={-180}
                  max={180}
                  defaultValue={person.location?.longitude ?? ""}
                />
              </Field>
              <label className="verified-filter">
                <input
                  form="public-profile-editor"
                  type="checkbox"
                  name="publicLocation"
                />
                {t(
                  "Autorizo mostrar este punto público.",
                  "I authorize displaying this public point.",
                )}
              </label>
            </>
          )}
        </div>
      }
      editor={
        <Panel title={t("Información del negocio", "Business information")}>
          <form
            key={`${person.id}-${language}`}
            id="public-profile-editor"
            className="eco-form"
            onSubmit={submit}
            onChange={(event) => previewChanged(event.currentTarget)}
          >
            <div className="eco-form-grid">
              <Field label={t("Nombre profesional", "Professional name")}>
                <Input
                  name="name"
                  defaultValue={person.name}
                  required
                  maxLength={100}
                />
              </Field>
              <Field label={t("Ciudad de la sede", "Office city")}>
                <Input
                  name="city"
                  defaultValue={person.city}
                  required
                  maxLength={100}
                />
              </Field>
            </div>
            <Field label={t("Presentación", "About us")}>
              <Textarea
                name="bio"
                defaultValue={person.bio[language]}
                rows={4}
                required
                maxLength={2000}
              />
            </Field>
            <div className="eco-form-grid">
              <Field label={t("Años de experiencia", "Years of experience")}>
                <Input
                  type="number"
                  name="years"
                  min={0}
                  max={100}
                  required
                  defaultValue={person.years}
                />
              </Field>
              <Field label={t("Horario de atención", "Opening hours")}>
                <Input
                  name="hours"
                  maxLength={200}
                  defaultValue={details.hours}
                />
              </Field>
              <Field label={t("Teléfono público", "Public phone")}>
                <Input
                  type="tel"
                  name="phone"
                  maxLength={32}
                  defaultValue={details.phone}
                />
              </Field>
              <Field label={t("Correo público", "Public email")}>
                <Input
                  type="email"
                  name="email"
                  maxLength={254}
                  defaultValue={details.email}
                />
              </Field>
            </div>
            <Field
              label={t(
                "Ciudades de cobertura (separadas por comas)",
                "Service cities (comma separated)",
              )}
            >
              <Input
                id="profile-coverage"
                name="coverage"
                value={coverageInput}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const selected = value.split(",").map((item) => normalize(item.trim()));
                  setCoverageCityIds(coverageCityIds.filter((id) =>
                    namesOfServiceCities([id]).some((name) => selected.includes(normalize(name)))));
                  updateCoverage(value);
                }}
                maxLength={500}
              />
            </Field>
            <CoverageCityPicker ids={coverageCityIds} onChange={changeCities} language={language} preferredCountry={person.country} />
            <p className="eco-note">
              {categoryName(person.categoryId, language)} · {person.region} ·{" "}
              {person.country}
            </p>
            <details>
              <summary>
                {t("Foto de perfil y portada", "Profile photo and cover")}
              </summary>
              <div className="eco-form-grid">
                <Field label={t("Foto de perfil", "Profile photo")}>
                  <select name="photoId" defaultValue={details.photoId}>
                    <option value="">
                      {t("Foto actual", "Current photo")}
                    </option>
                    {person.portfolio.map((image) => (
                      <option key={image.id} value={image.id}>
                        {image.title[language]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Portada", "Cover")}>
                  <select name="coverId" defaultValue={details.coverId}>
                    <option value="">
                      {t("Primera imagen de la galería", "First gallery image")}
                    </option>
                    {person.portfolio.map((image) => (
                      <option key={image.id} value={image.id}>
                        {image.title[language]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </details>
            <fieldset>
              <legend className="font-semibold">
                {t("Redes sociales y página web", "Social media and website")}
              </legend>
              <p className="eco-note">
                {t(
                  "Los contactos aparecerán en tu perfil público. Usa el prefijo internacional para WhatsApp y una dirección completa para los enlaces. Deja el campo vacío para quitar un contacto.",
                  "Contacts appear on your public profile. Use the international dialing code for WhatsApp and a full URL for links. Leave a field empty to remove a contact.",
                )}
              </p>
              <div className="eco-form-grid">
                {socialPlatforms.slice(0, 2).map(([key, es, en]) => (
                  <Field key={key} label={t(es, en)}>
                    <Input
                      name={key}
                      type={key === "whatsapp" ? "tel" : "url"}
                      maxLength={key === "whatsapp" ? 40 : 2048}
                      placeholder={
                        key === "whatsapp" ? "+1 404 555 0123" : "https://"
                      }
                      defaultValue={person.socialLinks?.[key] ?? ""}
                      onChange={(event) => {
                        const input = event.currentTarget;
                        input.setCustomValidity(
                          key === "whatsapp"
                            ? socialLinksSchema.shape.whatsapp.safeParse(
                                input.value.trim(),
                              ).success
                              ? ""
                              : t(
                                  "Introduce el número con + y el código del país.",
                                  "Enter the number with + and the country code.",
                                )
                            : !input.value.trim() ||
                                isPublicWebUrl(input.value.trim())
                              ? ""
                              : t(
                                  "Introduce un enlace completo con https://.",
                                  "Enter a full URL starting with https://.",
                                ),
                        );
                      }}
                    />
                  </Field>
                ))}
              </div>
              <details>
                <summary>
                  {t("Otras redes sociales", "More social networks")}
                </summary>
                <div className="eco-form-grid">
                  {socialPlatforms.slice(2).map(([key, es, en]) => (
                    <Field key={key} label={t(es, en)}>
                      <Input
                        name={key}
                        type="url"
                        maxLength={2048}
                        defaultValue={person.socialLinks?.[key] ?? ""}
                      />
                    </Field>
                  ))}
                </div>
              </details>
              <a className="text-link" href="#/workspace/contractor/google">
                {t(
                  "Administrar conexión con Google",
                  "Manage Google connection",
                )}
              </a>
            </fieldset>
            {locationError && <p role="alert">{locationError}</p>}
            <Button type="submit" disabled={saving}>
              {t("Guardar ficha", "Save record")}
            </Button>
            {saved && (
              <p role="status" className="eco-success">
                {t("Ficha actualizada.", "Record updated.")}
              </p>
            )}
          </form>
        </Panel>
      }
    />
  );
}
