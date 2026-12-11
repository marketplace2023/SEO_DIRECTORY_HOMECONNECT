import { categories, services, subcategories } from "@/data/catalog";
import type { Professional } from "./types";

export function professionalCategories(
  person: Pick<Professional, "categoryId" | "secondaryCategoryIds">,
) {
  return [person.categoryId, ...(person.secondaryCategoryIds ?? [])];
}

export function professionalSubcategories(
  person: Pick<Professional, "serviceIds" | "subcategoryIds">,
) {
  return (
    person.subcategoryIds ??
    subcategories
      .filter((area) =>
        services.some(
          (service) =>
            service.subcategoryId === area.id &&
            person.serviceIds.includes(service.id),
        ),
      )
      .map((area) => area.id)
  );
}

export function validSpecialties(
  person: Pick<
    Professional,
    "categoryId" | "secondaryCategoryIds" | "subcategoryIds" | "serviceIds"
  >,
) {
  const selected = professionalCategories(person);
  const areas = person.subcategoryIds ?? [];
  return (
    new Set(selected).size === selected.length &&
    selected.every((id) => categories.some((category) => category.id === id)) &&
    new Set(areas).size === areas.length &&
    areas.every((id) =>
      subcategories.some(
        (area) => area.id === id && selected.includes(area.categoryId),
      ),
    ) &&
    person.serviceIds.every((id) =>
      services.some(
        (service) => service.id === id && selected.includes(service.categoryId),
      ),
    )
  );
}
