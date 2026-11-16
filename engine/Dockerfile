# The engine's two images that Cloudflare Containers runs, each a Temporal worker, one target
# each: engine-main (src/worker.ts) and engine-media (src/media.ts), engine-main's with ffmpeg, which
# only it needs. Built from the repository root, so the workspace packages they import
# (@xhire/api, @xhire/common, @xhire/db, @xhire/email, @xhire/workflows) are in context:
#   pnpm engine image:build
#   docker build -f engine/Dockerfile --target engine-media .    (one image alone)
#
# node:24-slim (Debian), not Alpine: the Temporal SDK's native core needs glibc.
# Cloudflare runs linux/amd64 only, which image:build asks for (`docker build --platform
# linux/amd64`), so every stage runs on it.

# Only the engine and the workspace packages it depends on, split into manifests (json/)
# and sources (full/) so dependencies install in a layer that sources do not invalidate.
FROM node:24-slim AS prune
WORKDIR /app
COPY . .
RUN npx -y turbo@2.11.5 prune @xhire/engine --docker

# Every package the pruned lockfile names, downloaded once into a store of this stage's own
# (/pnpm-store), for both installs below to install offline from. Its layer depends on the
# lockfile alone (and the root manifest, whose packageManager picks pnpm's version), so a
# version bump, a script or a source change downloads nothing; only a dependency changed does.
# A layer, not a cache mount: Docker's builder drops cache mounts as it collects garbage.
FROM node:24-slim AS fetch
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY --from=prune /app/out/json/package.json ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN pnpm fetch --store-dir=/pnpm-store

FROM node:24-slim AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
# Offline, from fetch's store, mounted rather than copied, and copied from (not linked to), as
# the store is gone once this step ends; writable for pnpm's index, whose writes are dropped.
RUN --mount=type=bind,from=fetch,source=/pnpm-store,target=/pnpm-store,rw \
    pnpm install --frozen-lockfile --offline --package-import-method=copy --store-dir=/pnpm-store
COPY --from=prune /app/out/full/ ./
# Compiles the workspace packages and the engine, and pre-bundles the workflows
# (dist/bundle.js).
RUN pnpm turbo run build --filter=@xhire/engine

# The engine's main worker: production dependencies only, plus the compiled output.
FROM node:24-slim AS engine-main
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production
RUN corepack enable
# git, with the certificates it reaches GitHub over, to archive the repositories candidates
# submit (engine/src/assessment/bundle.ts).
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN --mount=type=bind,from=fetch,source=/pnpm-store,target=/pnpm-store,rw \
    pnpm install --frozen-lockfile --prod --offline --package-import-method=copy \
    --store-dir=/pnpm-store
COPY --from=build /app/packages/api/dist packages/api/dist
COPY --from=build /app/packages/common/dist packages/common/dist
COPY --from=build /app/packages/db/dist packages/db/dist
COPY --from=build /app/packages/workflows/dist packages/workflows/dist
COPY --from=build /app/email/dist email/dist
COPY --from=build /app/engine/dist engine/dist
COPY --from=build /app/engine/build.json engine/build.json

WORKDIR /app/engine
USER node
CMD ["node", "dist/worker.js"]

# The engine-media worker: engine-main's image with ffmpeg, to build interviews' final videos
# (engine/src/video/ffmpeg.ts), rsvg-convert to draw its SVG marks as PNGs, a font for the name it
# draws, Latin or Arabic, and the marks themselves (engine/assets/video/).
FROM engine-main AS engine-media
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg librsvg2-bin fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/engine/assets assets
USER node
CMD ["node", "dist/media.js"]
