#!/bin/bash
# Starts the whole local dev stack: Docker services (Temporal, r2dev, LiveKit), the local D1
# database, and every workspace's dev task (web, engine, agents, containers).
set -e

cd "$(dirname "$0")"

require_cmd() {
	if ! command -v "$1" >/dev/null 2>&1; then
		echo "ERROR: '$1' not found in PATH. Install with: $2" >&2
		exit 1
	fi
}
require_cmd node "nvm install (version in .nvmrc)"
require_cmd pnpm "corepack enable"
require_cmd docker "Docker Desktop"

# The required major comes from package.json engines.node (">=24" -> 24).
REQUIRED_NODE_MAJOR="$(node -p "require('./package.json').engines.node.match(/[0-9]+/)[0]")"
ACTIVE_NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "$ACTIVE_NODE_MAJOR" -lt "$REQUIRED_NODE_MAJOR" ]]; then
	echo "ERROR: Node $(node --version) is active; $REQUIRED_NODE_MAJOR or later is required (nvm use)." >&2
	exit 1
fi

if ! docker info >/dev/null 2>&1; then
	echo "ERROR: Docker is not running. Start Docker Desktop and try again." >&2
	exit 1
fi

echo "Installing workspace dependencies..."
pnpm install

# Reads a key's value from an env file.
get_env() {
	grep "^$2=" "$1" | cut -d= -f2-
}

# Writes KEY=VALUE into an env file, replacing the line if the key is already there.
set_env() {
	{
		grep -v "^$2=" "$1" || true
		echo "$2=$3"
	} >"$1.tmp"
	mv "$1.tmp" "$1"
}

# Env files are created from their .env.example on the first run. The Temporal API key is
# signed by the key whose public half is .temporal/jwks.json, also created on the first
# run; docker-compose.yml (.env) and the engine (engine/.env) both need it.
for dir in . engine agents; do
	if [[ ! -f "$dir/.env" ]]; then
		echo "Creating $dir/.env from $dir/.env.example..."
		cp "$dir/.env.example" "$dir/.env"
	fi
done
if [[ -z "$(get_env .env TEMPORAL_API_KEY)" ]]; then
	echo "Creating a Temporal API key..."
	pnpm scripts build
	# Direct pnpm, not `pnpm scripts temporal-token`: turbo prefixes each output line.
	set_env .env TEMPORAL_API_KEY "$(pnpm -s --filter @xhire/scripts temporal-token)"
fi
if [[ -z "$(get_env engine/.env TEMPORAL_API_KEY)" ]]; then
	set_env engine/.env TEMPORAL_API_KEY "$(get_env .env TEMPORAL_API_KEY)"
fi

# Our vault's local settings, with the root .env's VAULT_TOKEN: every workspace's env file takes
# the ones its example declares and it lacks or holds another value for, unless the root .env
# overrides them; web's env file is made, if need be. Without a token, or the vault, the files
# keep what they have. Direct pnpm, not `pnpm scripts vault`: turbo prefixes each output line.
pnpm scripts build
pnpm -s --filter @xhire/scripts vault

# Web signals the engine's workflows over Temporal's HTTP API, with the same key. Its env file
# holds keys only you have (Clerk's, unless the vault has them), so it is filled in only once it
# exists.
WEB_ENV=web/.env.development.local
if [[ -f "$WEB_ENV" && -z "$(get_env "$WEB_ENV" TEMPORAL_HTTP_URL)" ]]; then
	set_env "$WEB_ENV" TEMPORAL_HTTP_URL http://localhost:7243
fi
if [[ -f "$WEB_ENV" && -z "$(get_env "$WEB_ENV" TEMPORAL_API_KEY)" ]]; then
	set_env "$WEB_ENV" TEMPORAL_API_KEY "$(get_env .env TEMPORAL_API_KEY)"
fi

# The key the local /admin/vault seals its values under, made on the first run.
if [[ -f "$WEB_ENV" && -z "$(get_env "$WEB_ENV" VAULT_KEY)" ]]; then
	set_env "$WEB_ENV" VAULT_KEY "$(openssl rand -hex 32)"
fi

# The containers Worker starts Egress in local Docker (its wrangler env.local), with its secrets
# in containers/.dev.vars; the agent wakes it with the same EGRESS_TOKEN, made on the first run.
# An agents/.env from before the Worker ran locally gets its address too.
if [[ ! -f containers/.dev.vars ]]; then
	echo "Creating containers/.dev.vars from containers/.dev.vars.example..."
	cp containers/.dev.vars.example containers/.dev.vars
fi
if [[ -z "$(get_env containers/.dev.vars EGRESS_TOKEN)" ]]; then
	set_env containers/.dev.vars EGRESS_TOKEN "$(openssl rand -hex 32)"
fi
if [[ "$(get_env agents/.env EGRESS_TOKEN)" != "$(get_env containers/.dev.vars EGRESS_TOKEN)" ]]; then
	set_env agents/.env EGRESS_TOKEN "$(get_env containers/.dev.vars EGRESS_TOKEN)"
fi
if [[ -z "$(get_env agents/.env CONTAINERS_URL)" ]]; then
	set_env agents/.env CONTAINERS_URL http://localhost:8788
fi

# LiveKit advertises this machine's network address for media (docker-compose.yml): the one
# address both the browser and the Egress containers reach, where 127.0.0.1 would mean
# a container itself. It changes with the network, so it is looked up on every run.
NODE_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')"
if [[ -z "$NODE_IP" ]]; then
	echo "ERROR: no network address found for LiveKit's media. Connect to a network and try again." >&2
	exit 1
fi
set_env .env LIVEKIT_NODE_IP "$NODE_IP"

# The engine queries web's local D1 database, a SQLite file Miniflare creates on the first
# migration, under a hashed name: on a fresh checkout, migrations run first so it exists.
D1_DIR=web/.wrangler/state/v3/d1/miniflare-D1DatabaseObject
d1_file() {
	find "$D1_DIR" -name '*.sqlite' ! -name metadata.sqlite 2>/dev/null | head -1
}
if [[ -z "$(d1_file)" ]]; then
	echo "Creating the local D1 database..."
	pnpm web migrate:local
fi
if [[ "$(get_env engine/.env D1_FILE)" != "../$(d1_file)" ]]; then
	set_env engine/.env D1_FILE "../$(d1_file)"
fi

# The engine reads the CVs from web's local R2 bucket, kept next to its D1 database. Filled in
# for an engine/.env made before the engine read CVs.
if [[ -z "$(get_env engine/.env R2_BUCKET)" ]]; then
	set_env engine/.env R2_BUCKET xhire
fi
if [[ -z "$(get_env engine/.env R2_DIR)" ]]; then
	set_env engine/.env R2_DIR ../web/.wrangler/state/v3/r2
fi

echo "Starting Docker services..."
docker compose up -d

# On exit, including Ctrl-C: stop background jobs, and put the terminal back the way it
# was, since a dev process killed mid-way can leave it in raw mode or with the cursor
# hidden.
cleanup() {
	jobs -p | xargs kill 2>/dev/null || true
	stty sane 2>/dev/null || true
	tput cnorm 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# Temporal dispatches to the engine only once its build is the deployment's current
# version; this waits in the background for the worker to register, then promotes it.
pnpm engine dev:promote &

# Applies pending D1 migrations to the local database in the background, so the dev servers
# start meanwhile; only pending ones are applied, so every run is safe.
pnpm web migrate:local &

# Every workspace's dev task in parallel; one failing does not stop the others. The containers
# Worker's runs its local environment: Egress containers only, as the engine runs directly.
pnpm turbo run dev --continue=always --concurrency=20
