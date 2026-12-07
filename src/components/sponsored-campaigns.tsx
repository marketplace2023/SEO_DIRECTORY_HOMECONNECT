import { useMarketplaceOperations } from "@/lib/marketplace-operations";
import { useStore } from "@/domain/store";
import { profilePhoto } from "@/domain/public-profile";

export function SponsoredCampaigns({
  language,
  location,
  placement,
}: {
  language: "es" | "en";
  location: string;
  placement: "marketplace" | "directory";
}) {
  const { ads } = useMarketplaceOperations(location, placement);
  const { state } = useStore();
  const items = ads.flatMap((ad) => {
    const person = state.professionals.find(
      (entry) =>
        entry.id === ad.professionalId && entry.publication === "published",
    );
    return person ? [{ ad, person }] : [];
  });
  if (!items.length) return null;
  const label = language === "es" ? "Publicidad" : "Advertising";
  return (
    <section
      className="site-container my-6 rounded-xl border bg-white p-4"
      aria-label={label}
    >
      <h2 className="mb-3 text-lg font-bold">{label}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ ad, person }) => (
          <a
            key={ad.id}
            href={"#/professionals/" + encodeURIComponent(person.id)}
            className="flex min-w-0 items-center gap-3 rounded-lg border p-3 hover:border-brand"
          >
            <img
              src={profilePhoto(person)}
              alt=""
              className="size-12 rounded-md object-cover"
              loading="lazy"
            />
            <span className="min-w-0 break-words">
              <strong className="block">{ad.title}</strong>
              <small>{person.name}</small>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
