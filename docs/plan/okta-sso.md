# Okta sign-in: research and plan

Status: **research done, not built** (2026-12-03).
Goal: people sign in to W4 with their company's Okta account.

## Summary

Add Okta as a third OpenID Connect provider in the W4 API, next to Google and
Apple. The API already runs the whole browser flow and hands Synapse a JWT
login, so Okta fits without a new architecture. A single Okta org is about a
day of work. Supporting many customer Okta orgs, the iPhone sign-in sheet and
automatic deprovisioning (SCIM) are follow-ups.

## How W4 signs people in today

```
app ──open browser──▶ API /auth/oidc/<provider>/start
                       │  state + nonce + PKCE (S256), saved in oidc_sessions
                       ▼
                     provider sign-in page (Google / Apple)
                       │
                       ▼
                     API /auth/oidc/<provider>/callback
                       │  code → id_token (client secret held by the API), verified
                       │  account found / linked / created (accounts.ts)
                       ▼
app ◀──w4://auth?code=<one-time exchange code>
  │
  ├─▶ API POST /auth/exchange → { matrixLoginToken (2-min JWT), homeserverUrl, userId }
  └─▶ Synapse POST /login  type=org.matrix.login.jwt   (new device, E2EE as usual)
```

| Piece | File |
|---|---|
| Authorization-code flow, PKCE, id_token checks | `services/api/src/auth/oidc.ts` |
| Providers (Google, Apple) | `services/api/src/auth/oidc-providers.ts` |
| Start and callback routes, allowed redirects | `services/api/src/auth/oidc-routes.ts` |
| One-time exchange codes | `services/api/src/auth/exchange.ts` |
| Account create / find / link by verified email | `services/api/src/auth/accounts.ts` |
| Matrix JWT for Synapse | `services/api/src/auth/jwt.ts`, `infra/synapse/homeserver.template.yaml` (`jwt_config`) |
| Sign-in buttons | `apps/desktop/src/renderer/src/screens/welcome/SignInOptions.tsx` |
| `w4://` links | desktop `src/main/deeplinks.ts`; iPhone `apps/mobile/src/bridge/index.ts` (`appUrlOpen`) |

## Three ways to connect Okta to Matrix

| Option | How | Verdict |
|---|---|---|
| **A. The W4 API talks to Okta** | Okta is one more provider; Synapse login stays JWT. | **Chosen.** Reuses the existing code. New customer orgs are database rows (no Synapse restart). Matches what Okta's app catalog requires (a backend does the sign-in). |
| B. Synapse's built-in OIDC | `oidc_providers` in `homeserver.yaml`; clients use `m.login.sso` then `m.login.token`. | Each Okta org is static config. Synapse's OIDC cookie is `Secure; SameSite=None`, so it fails on our plain-HTTP LAN setup. `allow_existing_users` matches by username, which risks account takeover. |
| C. Matrix Authentication Service (MAS) | Okta is an upstream provider of MAS. Clients use the OAuth 2.0 login API (in the Matrix spec since v1.15, June 2025). | This is where Matrix is heading. But enabling MAS removes Synapse's `/login`, so `jwt_config` (our current login) stops working. MAS offers no JWT login, no SAML and no SCIM. Revisit later, with the W4 API as its single upstream provider. |

## Okta setup

- **App type: "Web Application"** (OIDC, client secret). The W4 API is the client, not the app, so it is not a "Native application".
- **Sign-in redirect URI:** `{API_URL}/auth/oidc/okta/callback`. Okta matches it exactly, so register one per environment.
- **Authorization server: the org server**, issuer `https://<org>.okta.com`.
  - Discovery: `https://<org>.okta.com/.well-known/openid-configuration`.
  - It is free, and it is the only server allowed for catalog (OIN) apps.
  - A custom server (`/oauth2/<id>`) needs the paid API Access Management add-on. We only need it for custom claims or scopes.
- **Scopes:** `openid email profile`.
  - No refresh tokens or `offline_access`: after sign-in the Matrix session is the session.
  - Org-server lifetimes are fixed: ID token 60 min (we use it once).
- **Sign-in page:** use Okta's hosted page (redirect). Okta advises against embedded webviews.
- **Testing:** the Integrator Free Plan allows 10 active users and is deactivated after 90 days without sign-ins. `http://localhost` redirects work.

## Plan

### Phase 1: one Okta org (about 1 day)

1. **Provider:** `oktaProvider(cfg)` in `oidc-providers.ts`.
   - Read the endpoints from the issuer's discovery document, cache them, and verify the exact `issuer`.
   - JWKS: `createRemoteJWKSet(<jwks_uri>)`.
   - Org server endpoints: `/oauth2/v1/authorize`, `/oauth2/v1/token` and `/oauth2/v1/keys`.
2. **Config:** add `OKTA_ISSUER`, `OKTA_CLIENT_ID` and `OKTA_CLIENT_SECRET` (secrets in `.env` only). Optionally `OKTA_LABEL` for the button text.
3. **Database:** a migration that adds `'okta'` to the `identities.provider` check (`001_accounts_auth.sql` allows only email, phone, google and apple).
4. **Types:** add `okta` to `IdentityProvider` (`accounts.ts`), `OidcProviderId`, and the `AuthProviders.oidc` enum in `packages/events/src/api.ts`. `providerFor()` in `oidc-routes.ts` accepts it.
5. **UI:** a "Continue with Okta" button in `SignInOptions.tsx`, shown only when the API lists it.
6. **Account linking:** do **not** link to an existing account just because Okta says the email is verified (see Security). New Okta identities get a new account, unless the email's domain is in `OKTA_EMAIL_DOMAINS`.
7. **Tests:**
   - Unit tests with a fake issuer: discovery, issuer and audience checks, nonce, a wrong signing key, a domain that isn't allowed.
   - A harness run against a local mock OIDC server, checking that sign-in reaches the conversation list.
   - A manual run against a real Okta developer org.

### Phase 2: many customer Okta orgs (2–3 days)

- **Data:** a `sso_connections` table: `id`, `name`, `issuer`, `client_id`, `client_secret` (encrypted at rest), `email_domains[]`, `enabled`, `created_at`. Plus admin endpoints (or a CLI) to add one.
- **Routes:** `/auth/oidc/okta/start?connection=<id>`, with the connection id saved in `oidc_sessions`.
- **Sign-in screen:** "Sign in with SSO". The person types a work email, and the API finds the connection by domain.
- **Identity key:** `(issuer, sub)`, never email. Store `subject = "<issuer>|<sub>"` or add an `issuer` column.
- **Okta app catalog (OIN), optional:**
  - Web Application on the org server only, with no refresh tokens and no custom scopes such as `groups`.
  - Must not rely on `email_verified`, and is limited to 3 per-tenant variables.
  - The app must be multi-tenant SaaS: self-hosted installs aren't eligible.
  - Submission goes through the OIN Wizard in an Integrator Free org, with a test admin account, a setup guide and a logo.

### Phase 3: iPhone sign-in sheet (half a day to a day)

- **Today:** `openExternal` in the iPhone app uses `window.open`, which sends people to Safari, then back via `w4://auth`. It works, but Apple's recommended sheet is **ASWebAuthenticationSession**.
- **Options:**
  - `@capgo/capacitor-social-login` v8 (Capacitor 8, ASWebAuthenticationSession, PKCE, has an Okta preset).
  - A small native plugin like our `WebTabsPlugin` that opens the API start URL and completes on the `w4` callback scheme.
  - `@capacitor/browser` uses SFSafariViewController, not the auth session.
- Keep the custom `w4://` scheme: https (universal link) callbacks need iOS 17.4+ and a domain.
- **Desktop** already follows the native-app guidance (RFC 8252): system browser plus the `w4://` protocol. No change needed. The macOS `open-url` handler only works in the packaged app.

### Phase 4: deprovisioning with SCIM (2–3 days, when a customer asks)

- Removing someone in Okta does not end their W4 session. Neither Synapse nor MAS supports SCIM (MSC4098 was closed in Nov 2025).
- Add a SCIM 2.0 endpoint to the W4 API (`/scim/v2/Users`, bearer token per connection, HTTPS only).
  - `active=false`: deactivate the Synapse user through the admin API, which logs out every device.
  - Create and update: pre-create the account and keep the display name in sync.
- SCIM needs Okta to reach our server, so it needs a public hostname.

## Security

- **Email linking can enable account takeover.** A customer's Okta admin can give any user any email. Today a verified email links to an existing W4 account, so linking Okta that way would let one company's admin sign in as someone else. Rules:
  - Only link by email when the domain belongs to that connection's `email_domains`.
  - Otherwise create a separate account, or let the person link it from Settings after proving the email with a code.
  - Key identities by `(issuer, sub)`.
- **Check everything in the id_token:** exact `issuer`, `aud = client_id`, `nonce`, the signature against the issuer's JWKS, and `exp`. The existing `verifyIdToken` does all of this; Okta only adds discovery.
- The **client secret** never leaves the API. The app only ever sees the one-time exchange code.
- **JWT secret:** `JWT_SECRET` can mint a login for any user. Keep it out of the repo and rotate it if it leaks (unchanged by Okta).
- **Allowed redirects:** `AUTH_REDIRECTS` stays the allow-list for where the API may send people back.

## End-to-end encryption

- Okta only proves who someone is; it does not unlock encrypted history. Every sign-in creates a new device that must be verified with the recovery key or from another device.
- After an Okta sign-in on a new device, show the existing "enter your recovery key / approve from another device" step.
- First-time Okta users go through onboarding and save a recovery key as usual.
- Resetting cross-signing keys normally needs re-authentication, which JWT login doesn't support yet. This is a known gap; with Okta the fix is a fresh Okta sign-in.

## Hosting prerequisites

- **Local testing:** Okta accepts `http://localhost` redirects, so phase 1 can be tested on this Mac (API at `http://localhost:8080`).
- **Other machines:** Okta's acceptance of plain-HTTP redirects to a LAN IP is unverified, and real customers need HTTPS anyway. A hostname and TLS for the API (Caddy) come before rollout. Login itself only needs our server to reach Okta, not the other way round; SCIM needs inbound access.

## Open decisions

1. **Whose Okta?** One org (ours) for now, or customers' orgs? This decides whether phase 2 comes now.
2. **Button:** a fixed "Continue with Okta" button, or "Sign in with SSO" that asks for a work email?
3. **Existing accounts:** should an Okta sign-in link to an existing email account when the domain matches?
4. **Required SSO:** should a company be able to require SSO for its domain, blocking email sign-in for those addresses?

## Not verified

- Whether Okta now accepts loopback redirects on any port. A 2022 Okta answer says no; our design doesn't need it.
- Whether Okta accepts `http://` redirects to non-localhost hosts (a LAN IP).
- Whether MAS works over plain HTTP or a bare IP.
- Whether MAS personal access tokens can stand in for a proper E2EE device login.
- How long OIN review takes.

## Sources

- Okta OIDC app integrations: https://help.okta.com/en-us/content/topics/apps/apps_app_integration_wizard_oidc.htm
- Okta authorization servers: https://developer.okta.com/docs/concepts/auth-servers/
- Okta token lifetimes: https://developer.okta.com/docs/api/openapi/okta-oauth/guides/overview/
- Okta redirect vs embedded sign-in: https://developer.okta.com/docs/concepts/redirect-vs-embedded/
- Okta Identity Engine: https://developer.okta.com/docs/concepts/oie-intro/
- OIN prerequisites: https://developer.okta.com/docs/guides/submit-app-prereq/main/
- OIN OIDC submission: https://developer.okta.com/docs/guides/submit-oin-app/openidconnect/main/
- Okta multi-tenant workshop: https://developer.okta.com/blog/2023/07/28/oidc_workshop
- Okta SCIM: https://developer.okta.com/docs/guides/scim-provisioning-integration-prepare/main/
- Okta org limits (Integrator Free Plan): https://developer.okta.com/docs/reference/org-defaults/
- Loopback ports in Okta (2022): https://devforum.okta.com/t/loopback-interface-redirection-ephemeral-ports-wildcard-ports-in-localhost-redirect-uri/22197
- RFC 8252, OAuth for native apps: https://www.rfc-editor.org/rfc/rfc8252
- Synapse OIDC: https://element-hq.github.io/synapse/latest/openid.html
- Synapse config (`oidc_providers`, `jwt_config`, `sso.client_whitelist`): https://element-hq.github.io/synapse/latest/usage/configuration/config_documentation.html
- Synapse JWT login: https://element-hq.github.io/synapse/latest/jwt.html
- Synapse admin API: https://element-hq.github.io/synapse/latest/admin_api/user_admin_api.html
- MAS upstream providers: https://element-hq.github.io/matrix-authentication-service/setup/sso.html
- MAS with Synapse: https://element-hq.github.io/matrix-authentication-service/setup/homeserver.html
- Matrix 1.15 (OAuth login API): https://matrix.org/blog/2025/06/26/matrix-v1.15-release/
- Next-gen auth status: https://areweoidcyet.com/
- Matrix client-server spec: https://spec.matrix.org/latest/client-server-api/
- MSC4098 (SCIM, closed): https://github.com/matrix-org/matrix-spec-proposals/pull/4098
- Electron deep links: https://www.electronjs.org/docs/latest/tutorial/launch-app-from-url-in-another-app
- Capacitor Browser: https://capacitorjs.com/docs/apis/browser
- Capgo social login: https://github.com/Cap-go/capacitor-social-login
- Okta Swift SDK: https://github.com/okta/okta-mobile-swift
- ASWebAuthenticationSession callbacks: https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession/callback
