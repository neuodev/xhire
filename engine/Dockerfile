# The engine's two images that Cloudflare Containers runs, each a Temporal worker, one target
# each: engine-main (src/worker.ts) and engine-media (src/media.ts), the same engine with ffmpeg,
# which only it needs. Built from the repository root, so the workspace packages they import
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
# The root manifest's packageManager alone (pnpm@12.16.1+sha512.…), for the pnpm stage to key on.
RUN node -p "require('./package.json').packageManager" > out/package-manager

# pnpm, at the version packageManager pins, downloaded once into this stage's layer, which every
# stage below builds on, so none downloads it again. Its layer depends on that one line alone: a
# change to the manifest's scripts or dependencies downloads nothing; a new pnpm does.
FROM node:24-slim AS pnpm
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY --from=prune /app/out/package-manager /tmp/package-manager
RUN corepack enable \
    && corepack install --global "$(cat /tmp/package-manager)" \
    && pnpm --version

# Every package the pruned lockfile names, downloaded once into a store of this stage's own
# (/pnpm-store), with the packages' metadata (/pnpm-cache), which pnpm checks the lockfile's
# supply-chain policy against (minimumReleaseAge, pnpm-workspace.yaml), for both installs below to
# install offline from. Its layer depends on the lockfile alone, so a version bump, a script or a
# source change downloads nothing; only a dependency changed does. A layer, not a cache mount:
# Docker's builder drops cache mounts as it collects garbage.
FROM pnpm AS fetch
COPY --from=prune /app/out/json/package.json ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN pnpm fetch --store-dir=/pnpm-store --cache-dir=/pnpm-cache

FROM pnpm AS build
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
# Offline, from fetch's store and metadata, mounted rather than copied, and copied from (not
# linked to), as they are gone once this step ends; writable for pnpm's index, whose writes are
# dropped.
RUN --mount=type=bind,from=fetch,source=/pnpm-store,target=/pnpm-store,rw \
    --mount=type=bind,from=fetch,source=/pnpm-cache,target=/pnpm-cache,rw \
    pnpm install --frozen-lockfile --offline --package-import-method=copy \
    --store-dir=/pnpm-store --cache-dir=/pnpm-cache
COPY --from=prune /app/out/full/ ./
# Compiles the workspace packages and the engine, and pre-bundles the workflows
# (dist/bundle.js).
RUN pnpm turbo run build --filter=@xhire/engine

# The engine as it runs: production dependencies only, plus the compiled output, in /app. Both
# images copy it in last, onto their system packages, so a new build of the engine changes only
# that last layer, and their system packages stay cached.
FROM pnpm AS app
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN --mount=type=bind,from=fetch,source=/pnpm-store,target=/pnpm-store,rw \
    --mount=type=bind,from=fetch,source=/pnpm-cache,target=/pnpm-cache,rw \
    pnpm install --frozen-lockfile --prod --offline --package-import-method=copy \
    --store-dir=/pnpm-store --cache-dir=/pnpm-cache
COPY --from=build /app/packages/api/dist packages/api/dist
COPY --from=build /app/packages/common/dist packages/common/dist
COPY --from=build /app/packages/db/dist packages/db/dist
COPY --from=build /app/packages/workflows/dist packages/workflows/dist
COPY --from=build /app/email/dist email/dist
COPY --from=build /app/engine/dist engine/dist

# The system packages both workers need: git, with the certificates it reaches GitHub over, to
# archive the repositories candidates submit (engine/src/assessment/bundle.ts). Built on pnpm
# alone, never on the engine's code, so a new build installs nothing here.
FROM pnpm AS runtime
ENV NODE_ENV=production
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# The engine-media worker's system packages, on the runtime's: ffmpeg, to build interviews' final
# videos (engine/src/video/ffmpeg.ts), rsvg-convert to draw its SVG marks as PNGs, and a font for
# the name it draws, Latin or Arabic. On the runtime alone too, so a new build installs nothing here
# either: the minute and a half ffmpeg takes is paid once, not every release.
FROM runtime AS media-runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg librsvg2-bin fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# The engine's main worker: the runtime, then the engine.
FROM runtime AS engine-main
COPY --from=app /app ./
WORKDIR /app/engine
USER node
CMD ["node", "dist/worker.js"]

# The engine-media worker: the media runtime, then the engine and the marks it draws on a final
# video (engine/assets/video/).
FROM media-runtime AS engine-media
COPY --from=app /app ./
COPY --from=build /app/engine/assets engine/assets
WORKDIR /app/engine
USER node
CMD ["node", "dist/media.js"]
