import type {
  SeoCitation,
  SeoContent,
  SeoDirectory,
  SeoListing,
} from "./local-seo";

export type SeoDirectoryBusiness = {
  id: string;
  name: string;
  city: string;
  nap: boolean;
  gbp: boolean;
  social: boolean;
  website: boolean;
};

export type SeoBacklink = {
  id: string;
  professionalId: string;
  sourceUrl: string;
  targetUrl: string;
  active: boolean;
  updatedAt: string;
};

export type SeoDirectoryDashboard = {
  companies: SeoDirectoryBusiness[];
  directories: SeoDirectory[];
  citations: (Pick<
    SeoCitation,
    "id" | "directory" | "status" | "observedAt"
  > & {
    professionalId: string;
    matchesNap: boolean;
  })[];
  listings: (Pick<SeoListing, "directoryId" | "status" | "updatedAt"> & {
    professionalId: string;
  })[];
  content: (Pick<
    SeoContent,
    "id" | "title" | "type" | "status" | "author" | "updatedAt" | "rating"
  > & { professionalId: string; sourceHost?: string; responded?: boolean })[];
  keywords: {
    professionalId: string;
    keyword: string;
    active: boolean;
    updatedAt: string;
  }[];
  backlinks: SeoBacklink[];
  observations: {
    id: string;
    professionalId: string;
    keyword: string;
    engine: "google_maps" | "google_local";
    size: number;
    observedAt: string;
    source: string;
    points: { row: number; column: number; rank: number | null }[];
    results: { title: string; position: number }[];
  }[];
};
