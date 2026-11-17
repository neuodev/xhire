# engine

Xhire's backend: every workflow and activity, run by two Temporal workers in TypeScript.

```
src/worker.ts          the engine worker: every workflow, and every activity but the video ones
src/media.ts           the engine-media worker: the video activities, on a larger container
src/runner.ts          connects to Temporal and runs a worker (Worker Versioning, PINNED)
src/config.ts          the few environment settings: address, API key, TLS
src/version.ts         the build ID: package.json's version, semver
src/workflows/         deterministic orchestration (no I/O), bundled by webpack
src/activities/        everything that talks to the world (LLMs, D1, R2, WAHA, LiveKit)
scripts/bundle.ts      pre-bundles the workflows into dist/bundle.js at build time
scripts/promote.ts     development only: makes the local build current (see below)
scripts/plan.ts        development only: writes an assessment review's plan, to check by hand
scripts/render.ts      development only: builds an interview's final video, to watch
assets/video/          the logo, muted mic and camera-off slate drawn on a final video, as SVG
Dockerfile             node:24-slim images for Cloudflare Containers, built from the repo root
```

The namespace (`default`) and task queues (`main`, `media`) are fixed in `@xhire/workflows`,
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
their first poll and makes it current (`scripts/src/release/temporal.ts`).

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

A release is an immutable pair of images (engine-main and engine-media) per version: package.json's
`version`, which is the build ID Temporal pins workflows to, and the images' tag. Bump it by semver,
by what the release changes for runs pinned to the build before it (`src/version.ts`):

```
major   workflow code a run started on the old build could not replay    1.0.1 → 2.0.0
minor   something new, the old build's runs replaying as they were       1.0.1 → 1.1.0
patch   a fix that leaves workflow code as it was, as an activity's      1.0.0 → 1.0.1
```

Then give the version its containers in `containers/wrangler.jsonc` (the procedure is there) and
run `pnpm scripts release`, which builds and pushes the images the registry lacks.
