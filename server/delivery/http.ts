/** Shared request schemas for J2 route handlers. */
import { z } from "zod";

export const ForwardRefInput = z.union([z.object({ token: z.string().min(16).max(200) }), z.object({ id: z.string().min(1).max(100) })]);

export const Recipients = z
  .array(z.object({ candidateRowId: z.string().min(1).nullable(), confirmedKnown: z.literal(true), label: z.string().max(80).default("") }))
  .min(1)
  .max(10);

export const TextInput = z.object({ text: z.string().min(1).max(4000), clientNonce: z.string().min(1).max(100) });
export const TokenInput = z.object({ token: z.string().min(16).max(200) });
