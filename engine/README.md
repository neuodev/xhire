# engine

Xhire's backend: every workflow and activity, run by two Temporal workers in TypeScript.

```
src/worker.ts          the engine worker: every workflow, and every activity but the video ones
src/media.ts           the engine-media worker: the video activities, on a larger container
src/runner.ts          connects to Temporal and runs a worker (Worker Versioning, PINNED)
src/config.ts          the few environment settings: address, API key, TLS
src/version.ts         the build ID, from build.json
src/workflows/         deterministic orchestration (no I/O), bundled by webpack
src/activities/        everything that talks to the world (LLMs, D1, R2, WAHA, LiveKit)
scripts/bundle.ts      pre-bundles the workflows into dist/bundle.js at build time
scripts/promote.ts     development only: makes the local build current (see below)
scripts/plan.ts        development only: writes an assessment review's plan, to check by hand
scripts/render.ts      development only: builds an interview's final video, to watch
build.json             the build ID (`latest`) and the history of releases
assets/video/          the logo, muted mic and camera-off slate drawn on a final video, as SVG
Dockerfile             node:24-slim images for Cloudflare Containers, built from the repo root
```

The namespace (`default`) and task queues (`main`, `engine-media`) are fixed in `@xhire/workflows`,
shared with web, which starts workflows; the deployment names (`engine-main`, `engine-media`) are
fixed in `src/version.ts`. Each deployment has its own image, from one Dockerfile: `engine-main`, and
`engine-media`, the same with ffmpeg and rsvg-convert, which only the engine-media worker needs
(locally, `brew install ffmpeg librsvg`).

## Run locally

`./start.sh` at the root runs everything. To run the engine alone, start the local Temporal
stack and fill `.env` ([SETUP.md](../SETUP.md); `./start.sh` does both), then:

```sh
pnpm engine dev            # both workers on tsx watch, restarting on change
pnpm engine dev:promote    # once per new build ID
```

The engine uses Worker Versioning, so Temporal dispatches to a worker only once its build is its
deployment's current version, and the version exists only after the worker has polled.
`dev:promote` waits for both and promotes them. In production, `pnpm scripts release` creates each
version with a compute config, so Temporal's Worker Controller starts its containers, waits for
their first poll and makes it current (`scripts/src/release/workers.ts`).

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

A release is an immutable pair of images (engine-main and engine-media) per build ID. Add the build
to `build.json` (newest first, with what it changes for in-flight workflows) and point `latest`
at it, then:

```sh
pnpm engine image:build
pnpm engine image:push    # needs CLOUDFLARE_API_TOKEN, or `wrangler login`
```

and follow the rest of the procedure in `containers/wrangler.jsonc`. Bump the build ID whenever
workflow code changes in a way that could break replay of a run started on the old build.
