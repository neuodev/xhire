# engine

xhire's backend in Go. Every workflow and activity runs here, as a Temporal worker.

```
main.go                     wiring: config, Temporal client, worker, registrations
internal/config/            environment variables -> Config
workflows/                  deterministic orchestration (no I/O)
activities/                 everything that talks to the world (LLMs, D1, R2, WAHA, LiveKit)
Dockerfile                  static binary on distroless, linux/amd64 for Cloudflare
```

## Run locally

Start the local Temporal stack first (see the root README), then:

```sh
export TEMPORAL_ADDRESS=localhost:7233
export TEMPORAL_NAMESPACE=default
export TEMPORAL_TASK_QUEUE=xhire
export TEMPORAL_DEPLOYMENT_NAME=engine
export TEMPORAL_BUILD_ID=dev
export TEMPORAL_API_KEY="$(grep TEMPORAL_API_KEY ../.env | cut -d= -f2-)"
export TEMPORAL_TLS=false          # the local server is plaintext
export ENGINE_MAX_LIFETIME=1h      # default 9m, sized for Cloudflare

go run .
```

The engine uses Worker Versioning, so the server only dispatches to it once its version is
current:

```sh
temporal worker deployment set-current-version \
  --deployment-name engine --build-id dev --api-key "$TEMPORAL_API_KEY" --tls=false
```

Smoke test:

```sh
temporal workflow execute --type Ping --task-queue xhire --input '"local"' \
  --api-key "$TEMPORAL_API_KEY" --tls=false
```

## Test

```sh
go test ./...
```

Workflow tests run in-process with Temporal's test suite; no server needed. To catch
non-deterministic workflow code, also run Temporal's
[workflowcheck](https://github.com/temporalio/sdk-go/tree/master/contrib/tools/workflowcheck):

```sh
go run go.temporal.io/sdk/contrib/tools/workflowcheck@latest ./...
```

## Release

A release is an immutable image per build ID. See `invoker/wrangler.jsonc` for the full
procedure.

```sh
CLOUDFLARE_ACCOUNT_ID=... ENGINE_BUILD_ID=v2 pnpm --filter @xhire/engine image:build
CLOUDFLARE_ACCOUNT_ID=... ENGINE_BUILD_ID=v2 pnpm --filter @xhire/engine image:push
```
