# engine

Xhire's backend: every workflow and activity, run by a Temporal worker in TypeScript.

```
src/worker.ts          connects to Temporal and runs the worker (Worker Versioning, PINNED)
src/config.ts          the few environment settings: address, API key, TLS
src/version.ts         the build ID, from build.json
src/workflows/         deterministic orchestration (no I/O), bundled by webpack
src/activities/        everything that talks to the world (LLMs, D1, R2, WAHA, LiveKit)
scripts/bundle.ts      pre-bundles the workflows into dist/bundle.js at build time
scripts/promote.ts     development only: makes the local build current (see below)
scripts/plan.ts        development only: writes an assessment review's plan, to check by hand
build.json             the build ID (`latest`) and the history of releases
Dockerfile             node:24-slim image for Cloudflare Containers, built from the repo root
```

The namespace (`default`) and task queue (`main`) are fixed in `@xhire/common`, shared with
web, which starts workflows; the deployment name (`engine`) is fixed in `src/version.ts`.

## Run locally

`./start.sh` at the root runs everything. To run the engine alone, start the local Temporal
stack and fill `.env` ([SETUP.md](../SETUP.md); `./start.sh` does both), then:

```sh
pnpm engine dev            # tsx watch, restarts on change
pnpm engine dev:promote    # once per new build ID
```

The engine uses Worker Versioning, so Temporal dispatches to it only once its build is the
deployment's current version, and the version exists only after the worker has polled.
`dev:promote` waits for that and promotes it; in production the Worker Controller does.

Smoke test:

```sh
temporal workflow execute --type ping --task-queue main --input '"local"' \
  --api-key "$TEMPORAL_API_KEY" --tls=false
```

## Test

```sh
pnpm engine test
```

Workflow tests run against Temporal's time-skipping test server, which the first run
downloads; no Docker needed.

## Release

A release is an immutable image per build ID. Add the build to `build.json` (newest first,
with what it changes for in-flight workflows) and point `latest` at it, then:

```sh
CLOUDFLARE_ACCOUNT_ID=... pnpm engine image:build
CLOUDFLARE_ACCOUNT_ID=... pnpm engine image:push
```

and follow the rest of the procedure in `containers/wrangler.jsonc`. Bump the build ID whenever
workflow code changes in a way that could break replay of a run started on the old build.
