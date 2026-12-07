import { z } from "zod";
import type { Language } from "./types";

export const reviewCriteria = [
  ["quality", "Calidad del trabajo", "Work quality"],
  ["timing", "Puntualidad", "Timeliness"],
  ["communication", "Comunicación", "Communication"],
  ["cleanliness", "Limpieza", "Cleanliness"],
  ["value", "Relación calidad-precio", "Value for money"],
] as const;
const score = z.number().int().min(1).max(5);
export const reviewScores = z.object({
  quality: score.optional(),
  timing: score.optional(),
  communication: score.optional(),
  cleanliness: score.optional(),
  value: score.optional(),
});
export type ReviewScores = z.infer<typeof reviewScores>;
export type ContractorReview = {
  id: string;
  projectId: string;
  rating: number;
  text: string;
  reply?: string;
  featured?: boolean;
  createdAt: string;
  repliedAt?: string;
  replyUpdatedAt?: string;
  verifiedInteraction: boolean;
  aspects?: ReviewScores;
  replyHistory?: { action: "reply" | "delete"; at: string; text: string }[];
};
export type ModeratedReview = Pick<ContractorReview, "id" | "rating" | "text" | "reply" | "createdAt" | "projectId"> & {
  ownerId: string;
  professionalId: string;
  status: "pending" | "published" | "rejected";
  moderationNote?: string;
  moderationReason?: string;
  moderationHistory?: {
    status: "published" | "rejected";
    reason?: string;
    note: string;
    evidenceUrl?: string;
    actor: string;
    at: string;
  }[];
};
export type PublicReview = Pick<ContractorReview, "id" | "rating" | "text" | "reply" | "createdAt" | "featured" | "verifiedInteraction"> & {
  authorName?: string;
  sample?: boolean;
};
export type ReviewInvitation = {
  projectId: string;
  title: string;
  sentAt?: string;
};
export type ContractorReputation = {
  reviews: ContractorReview[];
  invitations: ReviewInvitation[];
};
export const reviewProjectPath = (projectId: string) =>
  "/workspace/owner/projects/" + encodeURIComponent(projectId);
export const inviteText = (title: string, language: Language) =>
  language === "es"
    ? `Gracias por confiar en nosotros para «${title}». Te invitamos a compartir tu experiencia desde el proyecto.`
    : `Thank you for trusting us with “${title}.” We'd like to hear about your experience. You can leave a review from the project.`;
