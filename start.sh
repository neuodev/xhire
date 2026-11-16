#!/bin/bash
# Starts the whole local dev stack: Docker services (Temporal, r2dev, LiveKit), the local D1
# database, and every workspace's dev task (web, engine, agents, containers).
#
#   ./start.sh          every workspace's dev task: watchers that reload on each change, and
#                       Storybook, Remotion Studio and React Email's preview
#   ./start.sh --lite   lighter on CPU and memory: web's dev task (next dev, its stream explorer and
#                       Storybook) and the containers Worker's `wrangler dev`, as they are; the
#                       engine and the agents built once and run as built (`start`), so a change
#                       to either takes a restart; no Remotion Studio or React Email
set -e

cd "$(dirname "$0")"

# Whether to start the lite stack (--lite above); any other argument stops with the usage.
LITE=false
for arg in "$@"; do
	if [[ "$arg" == "--lite" ]]; then
		LITE=true
	else
		echo "ERROR: unknown argument '$arg'. Usage: ./start.sh [--lite]" >&2
		exit 1
	fi
done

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
pnpm install --network-concurrency 2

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

# Writes KEY into an env file with a new random secret (64 hex characters), when it is empty:
# a secret this machine keeps to itself.
make_secret() {
	if [[ -z "$(get_env "$1" "$2")" ]]; then
		set_env "$1" "$2" "$(openssl rand -hex 32)"
	fi
}

# Copies KEY from the env file FROM to the env file TO when they differ: copy_env FROM TO KEY. For
# a secret two workspaces must hold alike, made in one of them.
copy_env() {
	if [[ "$(get_env "$2" "$3")" != "$(get_env "$1" "$3")" ]]; then
		set_env "$2" "$3" "$(get_env "$1" "$3")"
	fi
}

# Adds to an env file every setting its example has and it lacks, with the example's value, so
# a file made before a setting existed gets it; settings it has are left as they are.
add_missing() {
	# A last line without its newline would run into the first setting added.
	if [[ -s "$1" && -n "$(tail -c 1 "$1")" ]]; then echo >>"$1"; fi
	grep -E '^[A-Z0-9_]+=' "$2" | while IFS= read -r line; do
		if ! grep -q "^${line%%=*}=" "$1"; then
			echo "Adding ${line%%=*} to $1 from $2..."
			echo "$line" >>"$1"
		fi
	done
}

# Every workspace's env file, after the example it is made from on the first run, and which gets
# any setting added to the example since. Each setting comes from one of three places: its
# example, which holds the local stack's values (LiveKit's dev keys, r2dev's); the vault, which
# holds only the keys to outside services (Clerk, Anthropic, …); or this machine, which makes its
# own secrets below.
ENV_FILES=(
	".env:.env.example"
	"engine/.env:engine/.env.example"
	"agents/.env:agents/.env.example"
	"web/.env.development.local:web/.env.example"
	"containers/.dev.vars:containers/.dev.vars.example"
	"scripts/.env:scripts/.env.example"
)
for pair in "${ENV_FILES[@]}"; do
	file="${pair%%:*}"
	example="${pair#*:}"
	if [[ ! -f "$file" ]]; then
		echo "Creating $file from $example..."
		cp "$example" "$file"
	fi
	add_missing "$file" "$example"
done

# Opens an address in the browser, where this system has a way to: open on macOS, xdg-open on
# Linux. Elsewhere it does nothing; the address is printed anyway.
open_url() {
	if [[ "$(uname)" == Darwin ]]; then
		open "$1"
	elif command -v xdg-open >/dev/null 2>&1; then
		xdg-open "$1" >/dev/null 2>&1
	fi
}

# The vault's token is the one setting a checkout cannot make itself: without it the keys to
# outside services stay empty, and web and the agents fail. So the start stops here, saying where
# the token goes, and opens the vault's tokens with the dialog that makes one, Local picked
# (/admin/vault/tokens?env=local&token=new).
if [[ -z "$(get_env .env VAULT_TOKEN)" ]]; then
	VAULT_URL="$(get_env .env VAULT_URL)"
	NEW_TOKEN_URL="${VAULT_URL:-https://xhire.net}/admin/vault/tokens?env=local&token=new"
	TOKEN_LINE="$(grep -n '^VAULT_TOKEN=' .env | cut -d: -f1)"
	echo "ERROR: .env has no VAULT_TOKEN, which fills every workspace's keys to outside services." >&2
	echo "  1. Make a token for local: $NEW_TOKEN_URL" >&2
	echo "  2. Put it in .env${TOKEN_LINE:+:$TOKEN_LINE} as VAULT_TOKEN=…, and run ./start.sh again." >&2
	echo "More in SETUP.md." >&2
	open_url "$NEW_TOKEN_URL"
	exit 1
fi

# Our vault's local settings, with the root .env's VAULT_TOKEN: every env file takes, for its
# folder's workspace, the ones its example declares and it lacks or holds empty; a value it holds
# is its own and stays (`pnpm -s --filter @xhire/scripts vault --skip-overrides` replaces those
# too). Settings the vault lacks are never touched. When the vault cannot be reached, the files
# keep what they have. Direct pnpm, not `pnpm scripts vault`: turbo prefixes each output line.
pnpm scripts build
pnpm -s --filter @xhire/scripts vault

# The local Temporal server's API key, this machine's own: signed with the key pair temporal-token
# makes in .temporal/dev/ on its first run, whose public half (jwks.json) docker-compose.yml gives
# the server. Without jwks.json no key can be checked, so a new pair signs a new key. The engine,
# web and the interviewer (which tells the application's workflow the interview ended) call the
# server with the same key.
if [[ -z "$(get_env .env TEMPORAL_API_KEY)" || ! -f .temporal/dev/jwks.json ]]; then
	echo "Signing this machine's Temporal API key..."
	if [[ ! -f .temporal/dev/jwks.json ]]; then rm -f .temporal/dev/private.pem; fi
	set_env .env TEMPORAL_API_KEY "$(pnpm -s --filter @xhire/scripts temporal-token)"
fi
copy_env .env engine/.env TEMPORAL_API_KEY
copy_env .env web/.env.development.local TEMPORAL_API_KEY
copy_env .env agents/.env TEMPORAL_API_KEY

# The agent wakes Egress through the containers Worker with EGRESS_TOKEN, which both hold alike.
make_secret containers/.dev.vars EGRESS_TOKEN
copy_env containers/.dev.vars agents/.env EGRESS_TOKEN

# Web's own secret: the key the local /admin/vault seals its values under.
make_secret web/.env.development.local VAULT_KEY

# The Temporal UI reads offloaded payloads through web's codec server, at an endpoint carrying
# web's CODEC_SECRET (docker-compose.yml).
make_secret web/.env.development.local CODEC_SECRET
set_env .env TEMPORAL_CODEC_ENDPOINT \
	"http://localhost:3000/temporal/codec/$(get_env web/.env.development.local CODEC_SECRET)"

# The agent's live stream, which web's explorer serves beside `next dev`: the engine publishes to
# it with the secret web signs the pages' tickets with.
make_secret web/.env.development.local STREAM_SECRET
copy_env web/.env.development.local engine/.env STREAM_SECRET

# The key the local WAHA asks of every call, which docker-compose.yml will not start it without.
make_secret .env WAHA_API_KEY

# The keys to outside services, which only the vault holds: a workspace starts without them but
# fails where it calls the service, so each one still empty is named here.
VAULT_KEYS=(
	"web/.env.development.local:NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY CLERK_SECRET_KEY MANAGEMENT_ORG_ID GITHUB_TOKEN"
	"agents/.env:ANTHROPIC_API_KEY ELEVEN_API_KEY OPENAI_API_KEY GEMINI_API_KEY"
	"engine/.env:CLOUDFLARE_API_TOKEN ANTHROPIC_API_KEY CLERK_SECRET_KEY APIFY_TOKEN GITHUB_TOKEN"
)
for pair in "${VAULT_KEYS[@]}"; do
	file="${pair%%:*}"
	for key in ${pair#*:}; do
		if [[ -z "$(get_env "$file" "$key")" ]]; then
			echo "WARNING: $file has no $key; add it to the vault's local settings (/admin/vault)." >&2
		fi
	done
done

# LiveKit advertises this machine's network address for media (docker-compose.yml): the one
# address both the browser and the Egress containers reach, where 127.0.0.1 would mean
# a container itself. It changes with the network, so it is looked up on every run.
NODE_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')"
if [[ -z "$NODE_IP" ]]; then
	echo "ERROR: no network address found for LiveKit's media. Connect to a network and try again." >&2
	exit 1
fi
set_env .env LIVEKIT_NODE_IP "$NODE_IP"

# WAHA builds each image tag for one architecture (docker-compose.yml), so the local one is
# picked for this machine's: arm64 on Apple silicon, amd64 elsewhere.
case "$(uname -m)" in
arm64 | aarch64) set_env .env WAHA_VARIANT gows-arm ;;
*) set_env .env WAHA_VARIANT gows ;;
esac

# The engine and the interviewer query web's local D1 database, a SQLite file Miniflare creates on
# the first migration, under a hashed name: on a fresh checkout, migrations run first so it exists.
D1_DIR=web/.wrangler/state/v3/d1/miniflare-D1DatabaseObject
d1_file() {
	find "$D1_DIR" -name '*.sqlite' ! -name metadata.sqlite 2>/dev/null | head -1
}
if [[ -z "$(d1_file)" ]]; then
	echo "Creating the local D1 database..."
	pnpm web migrate:local
fi
for dir in engine agents; do
	if [[ "$(get_env $dir/.env D1_FILE)" != "../$(d1_file)" ]]; then
		set_env $dir/.env D1_FILE "../$(d1_file)"
	fi
done

# Where the services are is no setting: every workspace reads it from @xhire/common's hosts.ts. The
# addresses an env file made before kept are taken out, so none is left to mislead.
for file in engine/.env agents/.env web/.env.development.local containers/.dev.vars; do
	[[ -f "$file" ]] || continue
	for name in LIVEKIT_URL TEMPORAL_ADDRESS TEMPORAL_HTTP_URL TEMPORAL_TLS REDIS_URL REDIS_ADDRESS \
		REDIS_TLS R2_S3_ENDPOINT R2_BUCKET APP_URL STREAM_URL CONTAINERS_URL CLOUDFLARE_ACCOUNT_ID \
		D1_DATABASE_ID; do
		if grep -q "^$name=" "$file"; then
			grep -v "^$name=" "$file" >"$file.tmp"
			mv "$file.tmp" "$file"
		fi
	done
done

# The engine reaches web's local R2 bucket through r2dev's S3 API, which takes any keys. Filled in
# for an engine/.env made before it did (see .env.example).
if [[ -z "$(get_env engine/.env R2_ACCESS_KEY_ID)" ]]; then
	set_env engine/.env R2_ACCESS_KEY_ID devkey
	set_env engine/.env R2_SECRET_ACCESS_KEY secret
fi
# The scripts' backup writes to the bucket its R2 keys reach: r2dev's, unless an R2 API token's
# are put in their place for production's. Filled in for a scripts/.env that left them
# empty (see scripts/.env.example).
if [[ -z "$(get_env scripts/.env R2_ACCESS_KEY_ID)" ]]; then
	set_env scripts/.env R2_ACCESS_KEY_ID devkey
	set_env scripts/.env R2_SECRET_ACCESS_KEY secret
fi
# The engine reads the interviews' rooms and recordings from the compose LiveKit, with its dev key
# pair. Filled in for an engine/.env made before it did (see .env.example).
if [[ -z "$(get_env engine/.env LIVEKIT_API_KEY)" ]]; then
	set_env engine/.env LIVEKIT_API_KEY devkey
	set_env engine/.env LIVEKIT_API_SECRET secret
fi

echo "Starting Docker services..."
docker compose up -d
# LiveKit's config holds LIVEKIT_NODE_IP, written above, and a running container keeps the address
# it started with, so a new network would leave Egress unable to connect. Recreated on every run.
docker compose up -d --force-recreate --no-deps livekit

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

# The lite stack runs the engine and the agents as built, so they are built first, before the
# promotion below starts its minute of waiting for the engine's worker to register.
if [[ "$LITE" == true ]]; then
	echo "Building the engine and the agents..."
	pnpm turbo run build --filter=@xhire/engine --filter=@xhire/agents
fi

# Temporal dispatches to the engine only once its build is the deployment's current
# version; this waits in the background for the worker to register, then promotes it.
pnpm engine dev:promote &

# Applies pending D1 migrations to the local database in the background, so the dev servers
# start meanwhile; only pending ones are applied, so every run is safe.
pnpm web migrate:local &

# The lite stack: web's dev task (next dev, its stream explorer and Storybook), the containers
# Worker's local Egress, and the engine's two workers and the agents as built; one failing does not
# stop the others.
if [[ "$LITE" == true ]]; then
	pnpm turbo run @xhire/web#dev @xhire/containers#dev @xhire/engine#start \
		@xhire/agents#start --continue=always
	exit
fi

# Every workspace's dev task in parallel; one failing does not stop the others. The containers
# Worker's runs its local environment: Egress containers only, as the engine runs directly.
pnpm turbo run dev --continue=always --concurrency=20
