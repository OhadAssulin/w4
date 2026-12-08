// App AI's marker on a message someone sent from an AI result ("AI summary · Claude Sonnet 5.5"). Every W4
// client shows it, whether or not App AI is on there: it describes the sender's message.
import { z } from "zod";

export const AiGeneratedSchema = z.object({
  /** The model's name as the sender's W4 showed it ("Claude Sonnet 5.5"). */
  model: z.string().min(1).max(60),
  /** What made it: "summary", "catch-up", "checklist". */
  feature: z.string().min(1).max(30),
});
export type AiGenerated = z.infer<typeof AiGeneratedSchema>;

/** The marker from a message's content (under W4.AI_GENERATED_KEY), or null when it's missing or malformed. */
export function parseAiGenerated(raw: unknown): AiGenerated | null {
  const parsed = AiGeneratedSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
