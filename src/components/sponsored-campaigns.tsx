import { useMarketplaceOperations } from "@/lib/marketplace-operations";
import { useStore } from "@/domain/store";
import { isMarketplaceProfessional } from "@/domain/us-area";
import type { Language } from "@/domain/types";
import { DirectorySponsored } from "./ecosystem/directory-support";

export function SponsoredCampaigns({ language, location }: {
  language: Language;
  location: string;
}) {
  const { ads, reviewCounts } = useMarketplaceOperations(location, "home");
  const { state } = useStore();
  const published = state.professionals.filter((person) =>
    person.publication === "published" && isMarketplaceProfessional(person),
  );
  return (
    <DirectorySponsored ads={ads} results={published} language={language} reviewCounts={reviewCounts}
      location={location} serviceId="" category="" surface="home" />
  );
}
