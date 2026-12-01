// Email address normalisation.
import { normaliseContactEmail } from "@w4/events";

export const MAX_EMAIL_LENGTH = 254;

export function normaliseEmail(input: string): string | null {
  const email = normaliseContactEmail(input);
  if (email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}
