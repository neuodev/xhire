# The engine image (a Temporal worker) that Cloudflare Containers runs. Built from the
# repository root, so the workspace packages it imports (@xhire/api, @xhire/common, @xhire/db,
# @xhire/email, @xhire/workflows) are in context:
#   CLOUDFLARE_ACCOUNT_ID=... pnpm engine image:build
#
# node:24-slim (Debian), not Alpine: the Temporal SDK's native core needs glibc.
# Cloudflare runs linux/amd64 only.

# Only the engine and the workspace packages it depends on, split into manifests (json/)
# and sources (full/) so dependencies install in a layer that sources do not invalidate.
FROM --platform=linux/amd64 node:24-slim AS prune
WORKDIR /app
COPY . .
RUN npx -y turbo@2.11.5 prune @xhire/engine --docker

FROM --platform=linux/amd64 node:24-slim AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir=/pnpm-store
COPY --from=prune /app/out/full/ ./
# Compiles the workspace packages and the engine, and pre-bundles the workflows
# (dist/bundle.js).
RUN pnpm turbo run build --filter=@xhire/engine

# Production dependencies only, plus the compiled output.
FROM --platform=linux/amd64 node:24-slim
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production
RUN corepack enable
# git, with the certificates it reaches GitHub over, to archive the repositories candidates
# submit (engine/src/assessment/bundle.ts); ffmpeg, to build interviews' final videos
# (engine/src/video/ffmpeg.ts), and a font for the name it draws, Latin or Arabic.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates ffmpeg fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --store-dir=/pnpm-store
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
