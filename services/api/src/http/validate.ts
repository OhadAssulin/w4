// zod parsing helpers for request bodies, queries and params.
import type { z } from "zod";

/** Parses or throws a ZodError (rendered as a 400 by the error handler). */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  return schema.parse(value ?? {});
}
