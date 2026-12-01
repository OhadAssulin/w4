// Consistent JSON errors: { error: { code, message } }.
import type { FastifyError, FastifyInstance } from "fastify";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const badRequest = (code: string, message: string) => new ApiError(400, code, message);
export const unauthorized = (message = "Sign in to continue.") => new ApiError(401, "unauthorized", message);
export const forbidden = (code: string, message: string) => new ApiError(403, code, message);
export const notFound = (message = "Not found.") => new ApiError(404, "not_found", message);
export const conflict = (code: string, message: string) => new ApiError(409, code, message);
export const tooMany = (message: string, retryAfterSeconds?: number) =>
  new ApiError(429, "rate_limited", message, retryAfterSeconds ? { "retry-after": String(retryAfterSeconds) } : {});

export function describeZodError(error: ZodError): string {
  const first = error.issues.slice(0, 3).map((issue) => {
    const path = issue.path.length ? issue.path.join(".") : "body";
    return `${path}: ${issue.message}`;
  });
  return `Invalid request. ${first.join("; ")}`;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_req, reply) => {
    void reply.status(404).send({ error: { code: "not_found", message: "Not found." } });
  });

  app.setErrorHandler((err: FastifyError | ApiError | ZodError, req, reply) => {
    if (err instanceof ApiError) {
      void reply.headers(err.headers).status(err.statusCode).send({ error: { code: err.code, message: err.message } });
      return;
    }
    if (err instanceof ZodError) {
      void reply.status(400).send({ error: { code: "invalid_request", message: describeZodError(err) } });
      return;
    }
    const status = typeof err.statusCode === "number" ? err.statusCode : 500;
    if (status >= 400 && status < 500) {
      const code = status === 413 ? "payload_too_large" : status === 415 ? "unsupported_media_type" : "invalid_request";
      void reply.status(status).send({ error: { code, message: status === 400 ? "Malformed request body." : err.message } });
      return;
    }
    // Log only the error's shape: driver errors can carry query parameters (emails, hashes).
    const code = (err as { code?: unknown }).code;
    req.log.error({ err: { type: err.name, message: err.message, code, stack: err.stack } }, "unhandled error");
    void reply.status(500).send({ error: { code: "internal_error", message: "Something went wrong on our side." } });
  });
}
