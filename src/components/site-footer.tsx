import { PiGlobeHemisphereWest, PiMapPin } from "react-icons/pi";
import { Brand } from "@/components/brand";
import { useStore } from "@/domain/store";
import { searchLocations, searchParams } from "@/domain/search";
import { portalHref } from "@/lib/portals";
import { navigate } from "@/lib/navigation";
import type { Language } from "@/domain/types";
import { publicCategories } from "@/data/catalog";
import "@/styles/footer.css";

export function SiteFooter({
  language,
  onLanguage,
  onNavigate,
  home = false,
}: {
  language: Language;
  onLanguage: (language: Language) => void;
  onNavigate: (path: string) => void;
  home?: boolean;
}) {
  const es = language === "es";
  const { state } = useStore();
  if (home) {
    const tradeIds = ["roofing", "plumbing", "hvac", "electrical", "painting", "landscaping", "flooring", "remodeling"];
    const columns = [
      {
        title: es ? "Servicios" : "Services",
        links: tradeIds.flatMap((id) => {
          const category = publicCategories.find((item) => item.id === id);
          return category ? [[`#/categories/${id}`, category.name[language]]] : [];
        }),
      },
      {
        title: es ? "Encontrar profesionales" : "Find a pro",
        links: [
          ["#/professionals", es ? "Ver profesionales" : "Browse professionals"],
          ["#/categories", es ? "Por servicio" : "By service"],
          ["#/areas", es ? "Por ciudad" : "By city"],
          ["#/coverage", es ? "Mapa de profesionales" : "Professional map"],
        ],
      },
      {
        title: es ? "Proyectos" : "Projects",
        links: [
          ["#/quote", es ? "Publicar un proyecto" : "Post a project"],
          ["#/resources/planificar", es ? "Ideas para el hogar" : "Home project ideas"],
        ],
      },
      {
        title: es ? "Recursos" : "Resources",
        links: [
          ["#/resources", es ? "Guías para propietarios" : "Homeowner guides"],
          ["#/resources/comparar", es ? "Comparar presupuestos" : "Compare quotes"],
          ["#/resources/credenciales", es ? "Verificar credenciales" : "Check credentials"],
        ],
      },
      {
        title: es ? "Para empresas" : "For businesses",
        links: [
          ["#/register?role=contractor", es ? "Registrar mi empresa" : "Register your company"],
          [portalHref("contractor", "/login"), es ? "Portal de contratistas" : "Contractor portal"],
        ],
      },
    ];
    return (
      <footer className="market-footer">
        <div className="site-container market-footer-grid">
          <div className="market-footer-brand">
            <Brand language={language} onClick={() => window.scrollTo({ top: 0, behavior: "instant" })} />
            <p>{es ? "Tu directorio de servicios para el hogar. Encuentra profesionales en tu comunidad." : "Your local home services directory for finding professionals in your community."}</p>
          </div>
          {columns.map(({ title, links }, index) => (
            <nav key={title} aria-label={index === 1 ? (es ? "Explora HOME CONNECT" : "Explore HOME CONNECT") : title}>
              <h2>{title}</h2>
              <ul>{links.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}</ul>
            </nav>
          ))}
        </div>
      </footer>
    );
  }
  const locations = searchLocations(state.professionals, language).sort(
    (a, b) => a.label.localeCompare(b.label, language),
  );
  const groups = [
    {
      title: es ? "Explora HOME CONNECT" : "Explore HOME CONNECT",
      links: [
        [
          "#/categories",
          es ? "Categorías y subcategorías" : "Categories and subcategories",
        ],
        [
          "#/professionals",
          es ? "Directorio de contratistas" : "Contractor directory",
        ],
        [
          "#/areas",
          es ? "Explorar por estado y ciudad" : "Explore by state and city",
        ],
        ["/georgia", es ? "Servicios en Georgia" : "Georgia local services"],
        ["#/coverage", es ? "Mapa de profesionales" : "Professional map"],
        ["#/", es ? "Volver al inicio" : "Back to home"],
      ],
    },
    {
      title: es ? "Para consumidores" : "For consumers",
      links: [
        ["#/quote", es ? "Solicitar un presupuesto" : "Request a quote"],
        ["#/workspace/owner", es ? "Mi espacio" : "My workspace"],
        ["#/workspace/owner/requests", es ? "Mis solicitudes" : "My requests"],
        ["#/workspace/owner/projects", es ? "Mis proyectos" : "My projects"],
        [
          "#/workspace/owner/favorites",
          es ? "Profesionales favoritos" : "Favorite professionals",
        ],
        ["#/register", es ? "Crear una cuenta" : "Create an account"],
      ],
    },
    {
      title: es ? "Para contratistas" : "For contractors",
      links: [
        [
          "#/login?next=%2Fworkspace%2Fcontractor",
          es ? "Acceder al portal" : "Portal sign in",
        ],
        [
          "#/register?role=contractor",
          es ? "Registrar mi empresa" : "Register my business",
        ],
        [
          portalHref("contractor", "/workspace/contractor/profile"),
          es ? "Mi ficha profesional" : "My professional profile",
        ],
        [
          portalHref("contractor", "/workspace/contractor/requests"),
          es ? "Oportunidades de trabajo" : "Job opportunities",
        ],
        [
          portalHref("contractor", "/workspace/contractor/proposals"),
          es ? "Mis propuestas" : "My proposals",
        ],
      ],
    },
    {
      title: es ? "Guías y recursos" : "Guides and resources",
      links: [
        ["#/resources", es ? "Todas las guías" : "All guides"],
        [
          "#/resources/planificar",
          es ? "Planificar un proyecto" : "Plan a project",
        ],
        [
          "#/resources/comparar",
          es ? "Comparar presupuestos" : "Compare quotes",
        ],
        [
          "#/resources/credenciales",
          es ? "Entender las credenciales" : "Understand credentials",
        ],
      ],
    },
  ];
  return (
    <footer className="site-footer footer-directory">
      <div className="site-container">
        <div className="footer-directory-grid">
          {groups.map((group) => (
            <nav
              key={group.title}
              aria-label={group.title}
              className="footer-directory-column"
            >
              <h2>{group.title}</h2>
              <ul>
                {group.links.map(([href, title]) => (
                  <li key={href}>
                    <a href={href}>{title}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <div className="footer-directory-column footer-preferences">
            <h2>{es ? "Preferencias" : "Preferences"}</h2>
            <label>
              <span>
                <PiGlobeHemisphereWest aria-hidden="true" />
                {es ? "Idioma" : "Language"}
              </span>
              <select
                aria-label={es ? "Idioma" : "Language"}
                value={language}
                onChange={(event) => onLanguage(event.target.value as Language)}
              >
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>
              <span>
                <PiMapPin aria-hidden="true" />
                {es ? "Ciudad o zona" : "City or area"}
              </span>
              <select
                aria-label={es ? "Ciudad o zona" : "City or area"}
                value=""
                onChange={(event) => {
                  if (!event.target.value) return;
                  const location = locations[Number(event.target.value)];
                  navigate(
                    "/professionals",
                    searchParams("", location.city, location.country),
                  );
                }}
              >
                <option value="">
                  {es ? "Explora una ubicación" : "Explore a location"}
                </option>
                {locations.map((location, index) => (
                  <option value={index} key={location.city + location.country}>
                    {location.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="footer-directory-bottom">
          <Brand language={language} full onClick={() => onNavigate("/")} />
          <div>
            <p>© {new Date().getFullYear()} HOME CONNECT</p>
            <p>
              {es
                ? "Prototipo · Perfiles y proyectos ilustrativos. Sin contrataciones reales."
                : "Prototype · Illustrative profiles and projects. No real bookings."}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
