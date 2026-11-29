# Setup

How a checkout gets running: what to install, the one thing to ask for, and what `./start.sh`
does with it.

## Requirements

Node 24 (`.nvmrc`), pnpm 11 (`corepack enable`), Docker Desktop, running, and Go 1.27 for the
`temporal` server build. You also need an Xhire account set as staff (`users.type`), to make a
token in the vault.

## First run

```sh
./start.sh
```

The first run makes every env file from its example, then stops: a checkout needs a token for
our vault, and it has none yet. It prints where the token goes and opens the page that makes one:

```
ERROR: .env has no VAULT_TOKEN, which fills every workspace's keys to outside services.
  1. Make a token for local: https://xhire.net/admin/vault/tokens?env=local&token=new
  2. Put it in .env:28 as VAULT_TOKEN=…, and run ./start.sh again.
```

1. On that page (sign in first if asked), name the token for the machine (`Galal's laptop`) and
   create it, with Local picked (and another environment too only if this machine pulls its
   settings). It is shown once: copy it before closing the dialog.
2. Put it in the root `.env` as `VAULT_TOKEN=xv_…`.
3. Run `./start.sh` again. It fills the env files, starts the Docker services (Temporal, r2dev,
   LiveKit, WAHA) and every workspace's dev task.

Every later run does the same; only what is missing is filled in.

`./start.sh --lite` is much lighter on CPU and memory: web's dev task and the containers Worker as
they are, the engine and the agents built once and run as built, and no Remotion Studio or React
Email. A change to the engine or the agents then takes a restart of `./start.sh --lite`.

## Where each setting comes from

Each workspace has its own env file, made from its example:

| Workspace  | Env file                     | Example                       |
| ---------- | ---------------------------- | ----------------------------- |
| (root)     | `.env`                       | `.env.example`                |
| engine     | `engine/.env`                | `engine/.env.example`         |
| agents     | `agents/.env`                | `agents/.env.example`         |
| web        | `web/.env.development.local` | `web/.env.example`            |
| containers | `containers/.dev.vars`       | `containers/.dev.vars.example` |
| scripts    | `scripts/.env`               | `scripts/.env.example`        |

Every setting comes from one of three places:

- **The example**, version-controlled: the local stack's URLs and dev keys (LiveKit's
  `devkey`/`secret`, r2dev's), and anything else the same on every machine. To change one for
  everyone, change the example.
- **The vault** ([/admin/vault](https://xhire.net/admin/vault), local environment): only the keys
  to outside services. Each file takes the ones for its workspace (`engine/.env`: engine's), else
  the ones for every workspace, and only those its example declares.
- **This machine**: secrets nothing outside it needs, which `./start.sh` makes on the first run
  and copies to every workspace that shares them.

| Made per machine     | In                         | Copied to                               |
| -------------------- | -------------------------- | --------------------------------------- |
| `TEMPORAL_API_KEY`   | `.env`                     | `engine/.env`, web's, `agents/.env`     |
| `EGRESS_TOKEN`       | `containers/.dev.vars`     | `agents/.env`                           |
| `VAULT_KEY`          | web's                      |                                         |
| `CODEC_SECRET`       | web's                      | `.env`, in `TEMPORAL_CODEC_ENDPOINT`    |
| `STREAM_SECRET`      | web's                      | `engine/.env`                           |
| `WAHA_API_KEY`       | `.env`                     |                                         |

`TEMPORAL_API_KEY` is signed by a key pair `./start.sh` makes in `.temporal/dev/`; the local
Temporal server checks it against the public half (`.temporal/dev/jwks.json`). Deleting
`.temporal/dev/` and running `./start.sh` again makes a new pair and key. Production's pair is
beside it, in `.temporal/prod/`: `temporal-token --prod production default:write` prints its
`TEMPORAL_API_KEY` and `TEMPORAL_JWKS`, each under its own heading; piped (`| pbcopy`), the
token alone.

`LIVEKIT_NODE_IP` and `WAHA_VARIANT` (root `.env`) and `D1_FILE` (`engine/.env`, `agents/.env`)
are looked up on every run, as they change with the network, the machine's architecture and the
local database. A setting added to an example since a file was made is added to the file, with
the example's value.

## What the vault holds

The local environment's keys to outside services, by workspace:

| Workspace | Settings                                                         |
| --------- | ---------------------------------------------------------------- |
| web       | `GITHUB_TOKEN`                                                   |
| agents    | `ANTHROPIC_API_KEY`, `ELEVEN_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` |
| engine    | `CLOUDFLARE_API_TOKEN`, `ANTHROPIC_API_KEY`, `APIFY_TOKEN`, `GITHUB_TOKEN` |

`./start.sh` warns about each one still empty after the pull. A workspace starts without them
but fails where it calls the service: web can't read a submitted repository without its GitHub
token, the agents exit on start, the engine's screening fails until its tokens are there.

Adding a key for a new service: add it, empty, to the workspace's example (with a comment on
where it comes from), add its value to the vault's local settings for that workspace, and add it
to `VAULT_KEYS` in `start.sh` so a missing one is warned about.

## Your own values

A value an env file already holds is yours and stays: the vault fills only settings that are
missing or empty, and never touches one it does not have. To point a workspace somewhere else
(another LiveKit, your own GitHub token), set the value in that workspace's env file.

To take the vault's values over yours:

```sh
pnpm -s --filter @xhire/scripts vault --skip-overrides
```

The secrets made per machine are the exception: `./start.sh` copies them over whatever a file
holds, as the workspaces sharing one must hold the same value.

## Local services

| Service     | Address                                  |
| ----------- | ---------------------------------------- |
| web         | http://localhost:3000                    |
| Temporal    | localhost:7233 (gRPC), localhost:7243 (HTTP) |
| Temporal UI | http://localhost:8080                    |
| LiveKit     | ws://localhost:7880                      |
| containers  | http://localhost:8788                    |
| WAHA        | http://localhost:3100/dashboard          |

WAHA needs your WhatsApp number linked once: see its comment in `docker-compose.yml`. Running
the engine alone: [engine/README.md](engine/README.md).

## Releasing web

Every push to `main` releases web alone (`.github/workflows/deploy.yml`, also run by hand), as
`pnpm web release` does: production's settings and wrangler's `CLOUDFLARE_API_TOKEN` from the
vault and no env file's, with the GitHub production environment's only secret, `VAULT_TOKEN` (a
token pulling Production alone). The engine, the agents and the containers Worker go out
only with the whole release, `pnpm scripts release`, from this machine: release there first a
change web needs from them. The root `.env`'s `VAULT_TOKEN` must pull Production: make one with
Local and Production picked, and put it there in place of a Local-only one.

The settings it takes, and whether each is a secret or a variable, are `KIND_BY_SETTING` in
[web/scripts/deploy.ts](web/scripts/deploy.ts), and `CLOUDFLARE_API_TOKEN` a secret: each must be
in the vault's Production settings, for web or for every workspace, of that kind, or the release
stops before sending anything. The Worker ends up with exactly `KIND_BY_SETTING`'s, never the
token; `VAULT_KEY` is the only secret it keeps of its own.

## Troubleshooting

- **`could not pull the vault: The vault at … answered 401`**: the token was revoked, mistyped,
  or does not pull Local. Make a new one, with Local picked.
- **A setting is still empty after a pull**: the vault has no value for it in that workspace,
  nor for every workspace; or the example does not declare it, so it is never asked for.
- **Temporal rejects the engine's key**: the engine or web holds an old one. `./start.sh` copies
  the root `.env`'s again; if `.temporal/dev/` was deleted, it signs a new one first.
