import { z } from "zod";
import type { Project } from "./types";

export const projectPlan = z
  .object({
    start: z.union([z.iso.date(), z.literal("")]),
    end: z.union([z.iso.date(), z.literal("")]),
    scope: z.string().trim().max(2000),
    paused: z.boolean(),
  })
  .refine(({ start, end }) => !start || !end || start <= end);

export const projectUpdate = z.object({
  percent: z.number().int().min(0).max(100),
  note: z.string().trim().min(1).max(1000),
  costCents: z.number().int().min(0).max(100_000_000),
});

export const projectDeliverable = z.object({
  title: z.string().trim().min(1).max(150),
  due: z.iso.date(),
});
export type ProjectPlan = z.infer<typeof projectPlan>;
export type ProjectUpdate = z.infer<typeof projectUpdate> & {
  id: string;
  at: string;
  editedAt?: string;
};

export function projectProgress(project: Project) {
  return project.status === "completed"
    ? 100
    : (project.updates?.[0]?.percent ??
        (project.milestones.length
          ? Math.round(
              (100 * project.milestones.filter((m) => m.done).length) /
                project.milestones.length,
            )
          : 0));
}

export function projectPhase(project: Project) {
  if (project.status === "completed") return "completed";
  if (project.plan?.paused) return "paused";
  return projectProgress(project) ||
    project.updates?.length ||
    project.milestones.some((milestone) => milestone.done)
    ? "progress"
    : "planned";
}
