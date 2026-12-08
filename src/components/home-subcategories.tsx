import { useState } from "react";
import {
  homeCategories,
  publicSubcategories as subcategories,
} from "@/data/catalog";
import type { Language } from "@/domain/types";
import { categoryIcon } from "@/components/category-icons";
import { ServiceBox } from "@/components/service-box";
import { NativeSelect } from "@/components/ui/native-select";
import { navigate } from "@/lib/navigation";

export function HomeSubcategories({ language }: { language: Language }) {
  const [selected, setCategoryId] = useState(homeCategories[0]?.id ?? "");
  const categoryId = homeCategories.some((item) => item.id === selected) ? selected : homeCategories[0]?.id;
  const es = language === "es";
  if (!categoryId) return null;
  return (
    <section
      className="site-container my-6 rounded-2xl bg-white px-4 py-6 sm:px-6 md:py-10"
      aria-labelledby="subcategory-title"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-2 text-xs font-semibold text-primary">
            {es
              ? "Encuentra el trabajo que necesitas"
              : "Find the work you need"}
          </p>
          <h2
            id="subcategory-title"
            className="text-2xl font-semibold tracking-tight md:text-3xl"
          >
            {es
              ? "Explora las áreas de cada oficio."
              : "Explore each trade's areas."}
          </h2>
        </div>
        <label className="grid w-full gap-2 text-xs font-semibold text-neutral-600 sm:w-72">
          <span>
            {es
              ? "Categoría para ver subcategorías"
              : "Category for subcategories"}
          </span>
          <NativeSelect
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {homeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name[language]}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {subcategories
          .filter((sub) => sub.categoryId === categoryId)
          .map((sub) => (
            <div key={sub.id} data-subcategory={sub.id}>
              <ServiceBox
                icon={categoryIcon(sub.categoryId)}
                name={sub.name[language]}
                onClick={() =>
                  navigate(
                    "/professionals",
                    new URLSearchParams({
                      category: categoryId,
                      subcategory: sub.id,
                    }),
                  )
                }
              />
            </div>
          ))}
      </div>
    </section>
  );
}
