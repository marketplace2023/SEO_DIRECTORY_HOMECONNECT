import { z } from "zod";
import type { Professional } from "./types";

export const profileDetails = z.object({
  hours: z.string().trim().max(200),
  email: z.union([z.literal(""), z.email().max(254)]),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine(
      (value) =>
        !value ||
        (/^[+0-9(). -]+$/.test(value) &&
          /\d{7,15}/.test(value.replace(/\D/g, "")) &&
          value.replace(/\D/g, "").length <= 15),
    ),
  photoId: z.string().max(100),
  coverId: z.string().max(100),
});
export type PublicProfileDetails = z.infer<typeof profileDetails>;
export const emptyProfileDetails: PublicProfileDetails = {
  hours: "",
  email: "",
  phone: "",
  photoId: "",
  coverId: "",
};

export function profilePhoto(person: Professional) {
  return (
    person.portfolio.find((image) => image.id === person.publicProfile?.photoId)
      ?.image || person.img
  );
}

export function profileCover(person: Professional) {
  return (
    person.portfolio.find((image) => image.id === person.publicProfile?.coverId)
      ?.image ||
    person.portfolio[0]?.image ||
    profilePhoto(person)
  );
}
