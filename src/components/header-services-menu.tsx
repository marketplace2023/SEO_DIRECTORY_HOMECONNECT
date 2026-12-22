import { useLayoutEffect, useRef, useState } from "react";
import { PiArrowLeft, PiArrowUpRight, PiCaretRight } from "react-icons/pi";
import { publicCategories, publicSubcategories } from "@/data/catalog";
import type { Language } from "@/domain/types";

export function HeaderServicesMenu({
  language,
  onNavigate,
}: {
  language: Language;
  onNavigate: () => void;
}) {
  const es = language === "es";
  const [categoryId, setCategoryId] = useState("");
  const previousCategory = useRef("");
  const menu = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const category = publicCategories.find(({ id }) => id === categoryId);
  const subcategories = category
    ? publicSubcategories.filter((item) => item.categoryId === category.id)
    : [];

  useLayoutEffect(() => {
    if (categoryId) {
      if (menu.current) menu.current.scrollTop = 0;
      backButton.current?.focus();
    } else if (previousCategory.current) {
      document
        .getElementById(`header-category-${previousCategory.current}`)
        ?.focus();
    }
  }, [categoryId]);

  return (
    <div className="header-services-menu" id="header-services-menu" ref={menu}>
      {category ? (
        <>
          <button
            ref={backButton}
            type="button"
            className="header-services-back"
            onClick={() => setCategoryId("")}
          >
            <PiArrowLeft aria-hidden="true" />
            {es ? "Volver a categorías" : "Back to categories"}
          </button>
          <div className="header-services-category">
            <h2>{category.name[language]}</h2>
            <a href={`#/categories/${category.id}`} onClick={onNavigate}>
              {es ? "Ver categoría" : "View category"}{" "}
              <PiArrowUpRight aria-hidden="true" />
            </a>
          </div>
          {subcategories.length ? (
            <ul
              className="header-services-subcategories"
              aria-label={es ? "Subcategorías" : "Subcategories"}
            >
              {subcategories.map(({ id, name }) => (
                <li key={id}>
                  <a
                    href={`#/categories/${category.id}/${id}`}
                    onClick={onNavigate}
                  >
                    {name[language]} <PiArrowUpRight aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="header-services-empty">
              {es
                ? "Esta categoría aún no tiene subcategorías."
                : "This category has no subcategories yet."}
            </p>
          )}
        </>
      ) : (
        <ul
          className="header-services-categories"
          aria-label={es ? "Categorías principales" : "Main categories"}
        >
          {publicCategories.map(({ id, name }) => (
            <li key={id}>
              <button
                id={`header-category-${id}`}
                type="button"
                onClick={() => {
                  previousCategory.current = id;
                  setCategoryId(id);
                }}
              >
                {name[language]} <PiCaretRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
