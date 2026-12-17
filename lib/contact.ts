/**
 * Contact form validation shared by the API route and its tests. The honeypot
 * field ("website") must stay empty; a filled one is treated as spam.
 */
import { z } from "zod";

export const CONTACT_LIMITS = {
  maxMessage: 5000,
  maxName: 100,
  maxSubject: 150,
} as const;

export const contactMessageSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name.").max(CONTACT_LIMITS.maxName, "Name is too long."),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254, "Email is too long.")
      .email("Enter a valid email address."),
    subject: z
      .string()
      .trim()
      .max(CONTACT_LIMITS.maxSubject, "Subject is too long.")
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null)),
    message: z
      .string()
      .trim()
      .min(10, "Tell us a little more (at least 10 characters).")
      .max(CONTACT_LIMITS.maxMessage, "Message is too long."),
    website: z.string().max(200).optional(),
  })
  .strict();

export type ContactMessageInput = z.infer<typeof contactMessageSchema>;

/** The first validation problem, in words a person can act on. */
export function contactValidationError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the form and try again.";
}
