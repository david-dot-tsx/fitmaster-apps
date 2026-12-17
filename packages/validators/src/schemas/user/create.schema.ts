import z from "zod";

import { credentialsSchema } from "../auth/shared.schema";
import { userBaseSchema } from "./shared.schema";

/**
 * Public self-registration always creates a CUSTOMER, so the input carries no role.
 * Unknown keys (e.g. a `role` sent by an old or malicious client) are stripped by zod.
 * Staff accounts are provisioned by the seed, never through this endpoint.
 */
export const userCreateInputSchema = credentialsSchema;
export type UserCreateInput = z.infer<typeof userCreateInputSchema>;

export const userCreateOutputSchema = userBaseSchema;
export type UserCreateOutput = z.infer<typeof userCreateOutputSchema>;

export const userCreateInputFormSchema = credentialsSchema
  .extend({
    passwordConfirmation: z.string().nonempty().min(8).max(64),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    message: "Passwords do not match",
    path: ["passwordConfirmation"],
  });
export type UserCreateInputForm = z.infer<typeof userCreateInputFormSchema>;
