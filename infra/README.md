# infra

The VPS, in Terraform: one DigitalOcean droplet in Frankfurt (`fra1`) that runs Redis, Temporal and
LiveKit, the volume that keeps its data, its firewall, and `livekit`, `temporal` and `redis` under
xhire.net pointing at it. Our agent and Egress run in Cloudflare's containers, not here.

| File                   | What it holds                                                           |
| ---------------------- | ----------------------------------------------------------------------- |
| `scripts/terraform.ts` | Runs Terraform with the vault's settings                                |
| `main.tf`              | Terraform and provider versions, the state in R2, the region and domain |
| `variables.tf`         | What it is given from the vault: the API tokens, SSH keys and addresses |
| `droplet.tf`           | The droplet (2 vCPU, 4 GB) and its data volume (10 GiB)                 |
| `cloudinit.tf`         | The droplet's first boot: SSH keys, the volume mounted, Docker          |
| `firewall.tf`          | SSH from our addresses; the services' ports to everyone                 |
| `dns.tf`               | The hosts under xhire.net, not proxied                                  |
| `outputs.tf`           | The droplet's address and hosts                                         |

## Running it

Every setting comes from our vault, production's, for the `infra` workspace: nothing is typed in or
kept in a file. `VAULT_TOKEN` must pull production (the shell's, else the root `.env`'s).

```sh
pnpm infra plan     # checks and tests infra/, then plans, and saves the plan
pnpm infra apply    # applies that saved plan, exactly as shown, then deletes it
pnpm infra output   # the droplet's address and hosts
```

A change is confirmed by applying the plan you read, not by answering a prompt: turbo does not
pass one on. Terraform's own arguments go after `--`: `pnpm infra plan -- -target=digitalocean_firewall.vps`.

## The vault's settings

Declared in /admin/vault for production, workspace `infra` (`scripts/terraform.ts`):

- `DIGITALOCEAN_TOKEN` (secret): read and write on DigitalOcean.
- `CLOUDFLARE_API_TOKEN` (secret): Zone Read and DNS Edit on xhire.net.
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (secrets): Object Read & Write on `xhire`, where the
  state is.
- `SSH_PUBLIC_KEYS` (variable): the public keys that may log in as root, one per line.
- `SSH_SOURCES` (variable): the addresses that may reach SSH, with their prefix length, one per
  line: `203.0.113.7/32`.

## The state

In the `xhire` bucket at `terraform/vps.tfstate` (`storage.terraform.state`), with a lock file
beside it while a plan or apply runs. It holds every secret the droplet is given, so it is never
kept on a laptop.

## Not rebuilt

A rebuilt droplet drops every call in progress, so it is made once:

- Its first boot only lets our keys in, mounts the volume at `/mnt/data` and installs Docker. A
  later change to `cloudinit.tf`, or to the image, is ignored rather than rebuilding it.
- The services, their configuration, and SSH keys added to the vault later reach it in place, over
  SSH (to come, with the services).
- A change Terraform can only make by rebuilding it (a new region, a new name) shows as `must be
  replaced` in the plan: read the plan before applying it.
- Resizing the droplet or the volume happens in place: the droplet powers off for a minute, the
  volume does not.

The data (Temporal's PostgreSQL) lives on the volume, not the droplet's disk, so it outlives the
droplet, and `prevent_destroy` makes Terraform refuse any plan that would delete the volume. To
remove it on purpose, take that line out in its own reviewed change first. DigitalOcean's droplet
backups do not cover volumes, so they are off: the droplet holds nothing Terraform cannot make again.

## Tests

`pnpm infra test` plans against mocked providers (`test/unit/`, one file per `.tf` file;
`test/mocks/` for what Cloudflare answers), so it reaches neither DigitalOcean nor Cloudflare.
`pnpm infra typecheck` checks the formatting and validates the configuration. Terraform has no
coverage report, so this workspace has none, as `temporal`'s Go tests have none.
