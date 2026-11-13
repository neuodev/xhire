# infra

The VPS, in Terraform: one DigitalOcean droplet in Frankfurt (`fra1`) that runs Postgres, Temporal,
Redis and LiveKit behind nginx, the volume that keeps their data, its firewall, and `livekit`,
`turn`, `temporal`, `temporal-ui` and `redis` under xhire.net pointing at it. Our agent and Egress run in Cloudflare's
containers, not here.

| File                   | What it holds                                                            |
| ---------------------- | ------------------------------------------------------------------------ |
| `scripts/terraform.ts` | Runs Terraform with the vault's settings and a registry credential       |
| `main.tf`              | Terraform and provider versions, the state in R2, the region and domain  |
| `variables.tf`         | What it is given: API tokens, SSH keys and addresses, services' secrets  |
| `droplet.tf`           | The droplet (2 vCPU, 4 GB) and its data volume (10 GiB)                  |
| `cloudinit.tf`         | The droplet's first boot: SSH keys, the volume mounted, Docker           |
| `firewall.tf`          | SSH from our addresses; the services' ports to everyone                  |
| `dns.tf`               | The hosts under xhire.net, not proxied                                   |
| `keys.tf`              | The SSH keys, kept in step with the vault, in place                      |
| `services.tf`          | `vps/` and its secrets delivered over SSH, then `docker compose up`      |
| `vps/`                 | What the droplet runs: compose, nginx, Temporal's and Postgres's config |
| `outputs.tf`           | The droplet's address and hosts                                          |

## Running it

Every setting comes from our vault, production's, for the `infra` workspace: nothing is typed in or
kept in a file. `VAULT_TOKEN` must pull production (the shell's, else the root `.env`'s), and your
SSH agent must hold one of `SSH_PUBLIC_KEYS`' keys: Terraform delivers the services over SSH.

```sh
pnpm infra plan     # checks and tests infra/, then plans, and saves the plan
pnpm infra apply    # applies that saved plan, exactly as shown, then deletes it
pnpm infra output   # the droplet's address and hosts
```

A change is confirmed by applying the plan you read, not by answering a prompt: turbo does not
pass one on. Terraform's own arguments go after `--`: `pnpm infra plan -- -target=digitalocean_firewall.vps`.
A plan carries a registry credential that lasts an hour: apply within it, or plan again.

An apply first asks LiveKit for its rooms, and stops while any is open, an interview or a
playground call, keeping the plan: a delivery may restart LiveKit, which drops every call on it.
Wait for them to end, then apply again. A LiveKit nothing answers at (before the first apply, or
down) has no calls to drop, so the apply goes on; one that refuses or does not answer stops it.
When LiveKit is not up to answer (a new droplet, before its first delivery), skip the question:
`pnpm infra apply -- --skip-livekit`.

## The vault's settings

Declared in /admin/vault for production, workspace `infra` (`scripts/terraform.ts`):

- `DIGITALOCEAN_TOKEN` (secret): read and write on DigitalOcean.
- `CLOUDFLARE_API_TOKEN` (secret): Zone Read and DNS Edit on xhire.net, and Containers Edit, to
  pull from Cloudflare's registry, on our account alone: wrangler finds the account from it.
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (secrets): Object Read & Write on `xhire`, where the
  state is and Temporal archives.
- `SSH_PUBLIC_KEYS` (variable): the public keys that may log in as root (`cat ~/.ssh/id_ed25519.pub`).
  Separate keys with commas: `ssh-ed25519 AAAA… galal,ssh-ed25519 BBBB… bob`. SSH is open to every
  address, as our addresses change; only these keys get in, as no password works.
- `POSTGRES_PASSWORD`, `REDIS_PASSWORD` (secrets): Temporal's database user's, and Redis's, which
  Egress and the engine present too.
- `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (secrets): the pair web, the agent and Egress sign with,
  and an apply lists LiveKit's rooms with.
- `TEMPORAL_JWKS` (variable): the public half of the key that signs production's
  `TEMPORAL_API_KEY`: its JWKS file, base64-encoded, under its own heading in what
  `pnpm -s --filter @xhire/scripts temporal-token --prod` prints. The delivery decodes
  it into `temporal/jwks.json` on the droplet, which Temporal checks every token with.
- `WORKER_CONTROLLER_TOKEN` (secret): what the Worker Controller presents to the containers Worker.
- `TEMPORAL_UI_USER` (variable), `TEMPORAL_UI_PASSWORD` (secret): the sign-in nginx asks for at
  `temporal-ui.xhire.net`. The user may not hold a colon, which ends a name in htpasswd.

None may hold a single quote: the droplet's `.env` quotes each value in them.

## The services

`vps/compose.yaml` says what runs, each image pinned. nginx faces the internet
(`vps/nginx/nginx.conf`): `wss://livekit.xhire.net`, `turns:turn.xhire.net:443`,
`temporal.xhire.net:443` (gRPC and HTTP), `https://temporal-ui.xhire.net` and
`redis.xhire.net:6380`; LiveKit's media goes straight to it. The rest listens on the loopback.

The Temporal UI has no sign-in of its own, so nginx asks for `TEMPORAL_UI_USER` and
`TEMPORAL_UI_PASSWORD`. Each delivery writes them for nginx with the password hashed
(`nginx/htpasswd` on the droplet), and restarts nginx: a running container would go on reading the
files the delivery replaced.

TLS is one Let's Encrypt certificate for the five hosts, kept on the volume. Cloudflare's free
certificates only cover what its proxy carries, HTTP, and these hosts are not proxied. The first
delivery gets it with certbot on port 80 before nginx starts; the `certbot` service renews it
twice a day through nginx, which reloads every 6 hours to serve the renewed one.

A candidate whose network blocks LiveKit's media ports still connects through LiveKit's TURN
server, which LiveKit offers clients on its own: over UDP on 3478, or over TLS on 443, where nginx
picks TURN out by its host name, ends TLS and hands it to LiveKit.

Any change to `vps/` or to a secret delivers again on the next apply: `vps/` copied to
`/opt/xhire`, the `.env` beside it, then `docker compose up`, which recreates only the services
whose configuration changed. To update a service, change its tag in `compose.yaml`, then plan and
apply. A LiveKit restart drops the calls in progress, so an apply waits until there are none (above).

Temporal is our own build (`temporal/`), in Cloudflare's registry at `temporal/package.json`'s
version. To update it, bump that version, then `pnpm temporal image:build` and `pnpm temporal
image:push` before planning. Its schema follows on its own: `temporal-schema` applies Temporal's
migrations to Postgres before the server starts. They only go forward: the delivery backs Postgres
up first (below), and stops if it cannot.

A closed workflow stays in Postgres 90 days, its history and its visibility record alike, then is
archived to R2 and deleted: the `default` namespace's retention, set in `compose.yaml`'s
`temporal-namespace` (`--retention 90d`). Changing it is an edit there and an apply, for workflows
that close after it. The archive URIs beside it are fixed for good: changing one means deleting
the namespace and every workflow in it.

## Backups

The `backup` service (`vps/backup/`) dumps both databases to R2 every night, and every delivery
takes one first when Postgres is running: `xhire/backups/postgres/<time>/temporal_history.dump`
and `temporal_visibility.dump` (`storage.backups.postgres`). Every backup of the last 30 days is
kept, however many; older ones are deleted once a new one is in, so a failed backup deletes nothing.

To restore one, on the droplet (`ssh root@<ip>`, `cd /opt/xhire`), with Temporal stopped so nothing
writes meanwhile:

```sh
docker compose stop temporal temporal-ui
docker compose run --rm --entrypoint sh backup -c '
  for db in temporal_history temporal_visibility; do
    rclone cat "r2:xhire/backups/postgres/<time>/$db.dump" |
      pg_restore --host=postgres --username=temporal --dbname="$db" --clean --if-exists
  done'
docker compose up --detach
```

## The state

In the `xhire` bucket at `terraform/vps.tfstate` (`storage.terraform.state`), with a lock file
beside it while a plan or apply runs. It holds every secret the droplet is given, so it is never
kept on a laptop.

## Not rebuilt

A rebuilt droplet drops every call in progress, so it is made once:

- Its first boot only lets our keys in, mounts the volume at `/mnt/data` and installs Docker. A
  later change to `cloudinit.tf`, or to the image, is ignored rather than rebuilding it.
- It is made with DigitalOcean's copy of our keys (`keys.tf`), so root has no password: a droplet
  made without one gets an expired password, which blocks every command over SSH.
- The services, their configuration, and SSH keys added to the vault later reach it in place, over
  SSH (`services.tf`, `keys.tf`).
- A change Terraform can only make by rebuilding it (a new region, a new name) shows as `must be
  replaced` in the plan: read the plan before applying it.
- Resizing the droplet or the volume happens in place: the droplet powers off for a minute, the
  volume does not.

The data (Postgres, and the Let's Encrypt certificate) lives on the volume, not the droplet's disk, so it
outlives the droplet, and `prevent_destroy` makes Terraform refuse any plan that would delete the
volume. To remove it on purpose, take that line out in its own reviewed change first.
DigitalOcean's droplet backups do not cover volumes, so they are off: the droplet holds nothing
Terraform cannot make again.

## Tests

`pnpm infra test` plans against mocked providers (`test/unit/`, one file per `.tf` file, with
`terraform.tfvars` for the variables; `test/mocks/` for what Cloudflare answers), so it reaches
neither DigitalOcean nor Cloudflare. `pnpm infra typecheck` checks the formatting and validates the
configuration. Both keep Terraform's files in `.terraform/checks` (`TF_DATA_DIR`), apart from the
real run's `.terraform`, which reaches the state in R2: there, they would load that state with
whatever AWS credentials this machine has. Terraform has no coverage report, so this workspace has none, as `temporal`'s Go
tests have none.
