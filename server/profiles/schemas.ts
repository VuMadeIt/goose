/** Validated inputs for signup/profile editing (spec §5.0 signup). */
import { z } from "zod";

const interests = z
  .array(z.string().trim().min(1).max(40))
  .max(10)
  .transform((xs) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()]);

const handle = z
  .string()
  .trim()
  .regex(/^@?[A-Za-z0-9._]{1,30}$/, "Instagram handles use letters, numbers, dots and underscores")
  .transform((h) => h.replace(/^@/, "").toLowerCase());

const fields = {
  displayName: z.string().trim().min(1, "Add a name").max(80),
  bio: z.string().trim().max(280),
  interests,
  goals: z.string().trim().max(280),
  instagramHandle: z.union([handle, z.literal("").transform(() => null), z.null()]),
  discoverable: z.boolean(),
  deliveryOptIn: z.boolean(),
};

export const ProfileInput = z.object({
  displayName: fields.displayName,
  bio: fields.bio.default(""),
  interests: fields.interests.default([]),
  goals: fields.goals.default(""),
  instagramHandle: fields.instagramHandle.default(null),
  discoverable: fields.discoverable.default(true),
  /** In-app delivery needs an explicit opt-in (spec §1). Off unless the person turns it on. */
  deliveryOptIn: fields.deliveryOptIn.default(false),
});
export type ProfileInput = z.input<typeof ProfileInput>;

/** No defaults here: a patch only touches the keys it names. */
export const ProfilePatch = z.object(fields).partial().strict();
export type ProfilePatch = z.input<typeof ProfilePatch>;
