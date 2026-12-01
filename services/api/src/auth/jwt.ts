// Short-lived JWTs for Synapse's org.matrix.login.jwt login type.
import { SignJWT } from "jose";
import { randomToken } from "../lib/crypto.js";

export const MATRIX_JWT_TTL_SECONDS = 120;

export interface MatrixTokenIssuer {
  issue(localpart: string): Promise<string>;
}

export function createMatrixTokenIssuer(secret: string): MatrixTokenIssuer {
  const key = new TextEncoder().encode(secret);
  return {
    issue(localpart) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuer("w4-api")
        .setAudience("w4-synapse")
        .setSubject(localpart)
        .setIssuedAt()
        .setNotBefore("0s")
        .setExpirationTime(`${MATRIX_JWT_TTL_SECONDS}s`)
        .setJti(randomToken(16))
        .sign(key);
    },
  };
}
