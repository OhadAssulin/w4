# Hosting W4 for other people

Run the backend on one machine (today: your Mac) and let other people's
W4 apps connect to it. The same setup moves to an AWS or Linux server later.

## How it fits together

```
 other computers ──► :8080  Caddy (infra/caddy) ─┬─ /_matrix/*  ──► Synapse   (127.0.0.1:8008)
                                                 └─ everything ──► W4 API  (127.0.0.1:8787)
 this computer ────► localhost:8787 / :8008 directly
```

- **One address.** Caddy is the only thing listening on the network. Postgres,
  Synapse, Mailpit and the agent gateway are bound to `127.0.0.1`.
- **Right Matrix address per person.** With `TRUST_PROXY=true` and
  `HOMESERVER_SAME_ORIGIN=true` (set by `scripts/setup-dev.mjs`), the API
  tells each app to use Matrix at the address it came in on: your app keeps
  `localhost`, a friend's app gets `http://<your-ip>:8080`.
- **Server name stays `w4.local`.** It is only a label in user IDs
  (`@u…:w4.local`) and never has to resolve, because federation is off.
  Accounts made now keep working when the server moves.

## Host: share your server

```sh
node scripts/setup-dev.mjs                      # once; adds the proxy settings to .env
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d
pnpm dev:api
pnpm dev:gateway
ipconfig getifaddr en0                          # your address, e.g. 192.168.1.20
node apps/desktop/scripts/check-hosting.mjs http://192.168.1.20:8080   # two people, encrypted, both ways
```

To watch it end to end, `pnpm --filter @w4/desktop build` and then
`node apps/desktop/scripts/two-people.mjs http://192.168.1.20:8080`. It runs two
real apps at once, one on the public address and one on localhost. They
befriend each other, open an encrypted DM and trade messages, and it saves
screenshots of both to `apps/desktop/.harness/two-people/`.

Restart `pnpm dev:api` after changing `.env` (the watcher only reloads on code changes).
Give friends the address from `ipconfig`. It changes if your Mac changes
network; a DHCP reservation on the router keeps it fixed.

## Friend: connect to it

1. Get the app. For now that's from source: clone the repo, `pnpm install`,
   `pnpm dev:desktop` (a packaged Mac app is the next step).
2. On the welcome screen click **Server: this computer · Change**, type the
   host's address (`192.168.1.20`; `:8080` is added for you) and **Connect**.
3. Restart the app if it asks, then **Continue with email**.

**Use this computer** switches back to a local server.

## Calls

Voice, video and screen sharing use MatrixRTC in the conversation and a
LiveKit media server, with media end-to-end encrypted (keys travel over
Matrix, so LiveKit never sees them).

```sh
brew install livekit        # once
pnpm dev:livekit            # next to dev:api and dev:gateway
```

LiveKit runs on the host, not in Docker: Docker on macOS can't forward its UDP
media port. `dev:livekit` restarts it whenever your network changes (it only
offers the addresses it saw at startup); tell friends your new address too. Call setup goes through the same `:8080` address
(`/livekit/sfu`); audio and video go straight to your Mac on **UDP 7882**
(TCP 7881 as a fallback). The first call may make macOS ask whether
`livekit-server` and Electron may accept incoming connections: allow both, or
calls connect but carry no media.

`node apps/desktop/scripts/call-test.mjs http://192.168.1.20:8080` checks a
ringing DM video call, screen sharing and a group voice call between two real
apps with fake camera and microphone.

## Who can reach it

| Where your friends are | What to use |
|---|---|
| Same Wi-Fi / office network | Your LAN address, e.g. `http://192.168.1.20:8080` |
| Anywhere else | [Tailscale](https://tailscale.com) on both machines; use your Tailscale address (`100.x.y.z`) |

**Don't port-forward 8080 from your router to the internet.** Sign-in is
email-only with no code (`EMAIL_SIGNIN=direct`), so anyone who can reach the
server can sign in as any email address. On a LAN or a Tailscale network only
people you let in can reach it.

If a friend can't connect but `check-hosting.mjs` passes on your Mac, check
the macOS firewall (System Settings → Network → Firewall) allows incoming
connections. Colima forwards ports through the built-in `ssh`.

## Later: a real server (AWS or Linux)

The pieces are in place; what's left:

1. Container images for `services/api` and `services/agent-gateway`, added to
   the compose file. Then point Caddy at them with `W4_API=api:8787`.
2. A domain: set `W4_SITE=w4.example.com`, publish ports 80 and 443 on Caddy
   (automatic HTTPS), and use `https://w4.example.com` as the server address.
3. `NODE_ENV=production`, `EMAIL_SIGNIN=code` with a real `SMTP_URL`
   (Resend, Postmark, SES…), and fresh secrets from `setup-dev.mjs`.
4. Backups of `infra/data/postgres` and `infra/data/synapse` (keys and media).
5. Keep the server name `w4.local`, or pick the final one **before** real
   users sign up: it can't change afterwards.
6. Push to Macs: Synapse calls the API's push gateway
   (`/_matrix/push/v1/notify`). Set `PUSH_GATEWAY_URL` to the address Synapse
   reaches the API at (e.g. `http://api:8787/_matrix/push/v1/notify`), and
   `W4_PUSH_GATEWAY_RANGE` in `setup-dev.mjs` to just that address's range:
   Synapse refuses private addresses unless they're in `ip_range_whitelist`.
