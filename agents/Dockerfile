# Our LiveKit agent's image, which Cloudflare Containers runs: one LiveKit worker (src/main.ts) that
# registers with LiveKit and takes the calls the containers Worker seats on it. Built from the
# repository root, so the workspace packages it imports (@xhire/common, @xhire/db,
# @xhire/workflows) are in context, tagged with this workspace's version:
#   pnpm agents image:build
#   pnpm agents image:push    (needs CLOUDFLARE_API_TOKEN, or `wrangler login`)
#
# node:24-slim (Debian), not Alpine: LiveKit's native modules (@livekit/rtc-node,
# @livekit/local-inference, onnxruntime-node) are built for glibc. Cloudflare runs linux/amd64
# only, which image:build asks for (`docker build --platform linux/amd64`), so every stage runs on
# it and pnpm installs their linux-x64-gnu packages here. No model is downloaded: the turn
# detector's and the VAD's weights are inside @livekit/local-inference's binary, and Silero's ONNX
# file inside its plugin.

# Only the agent and the workspace packages it depends on, split into manifests (json/) and
# sources (full/) so dependencies install in a layer that sources do not invalidate. patches/ is
# copied too, as the ElevenLabs plugin is patched (pnpm-workspace.yaml).
FROM node:24-slim AS prune
WORKDIR /app
COPY . .
RUN npx -y turbo@2.11.5 prune @xhire/agents --docker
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
# install offline from. Its layer depends on the lockfile alone (and the patches the workspace
# names), so a version bump, a script or a source change downloads nothing; only a dependency
# changed does. A layer, not a cache mount: Docker's builder drops cache mounts as it collects
# garbage.
FROM pnpm AS fetch
COPY --from=prune /app/out/json/package.json ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
COPY patches patches
RUN pnpm fetch --store-dir=/pnpm-store --cache-dir=/pnpm-cache

FROM pnpm AS build
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
COPY patches patches
# Offline, from fetch's store and metadata, mounted rather than copied, and copied from (not
# linked to), as they are gone once this step ends; writable for pnpm's index, whose writes are
# dropped.
RUN --mount=type=bind,from=fetch,source=/pnpm-store,target=/pnpm-store,rw \
    --mount=type=bind,from=fetch,source=/pnpm-cache,target=/pnpm-cache,rw \
    pnpm install --frozen-lockfile --offline --package-import-method=copy \
    --store-dir=/pnpm-store --cache-dir=/pnpm-cache
COPY --from=prune /app/out/full/ ./
# Compiles the workspace packages and the agent.
RUN pnpm turbo run build --filter=@xhire/agents

# The agent: production dependencies only, plus the compiled output.
FROM pnpm AS agents
ENV NODE_ENV=production
# The certificates the agent reaches LiveKit, the model providers, D1, R2 and Temporal over.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
COPY patches patches
RUN --mount=type=bind,from=fetch,source=/pnpm-store,target=/pnpm-store,rw \
    --mount=type=bind,from=fetch,source=/pnpm-cache,target=/pnpm-cache,rw \
    pnpm install --frozen-lockfile --prod --offline --package-import-method=copy \
    --store-dir=/pnpm-store --cache-dir=/pnpm-cache
COPY --from=build /app/packages/common/dist packages/common/dist
COPY --from=build /app/packages/db/dist packages/db/dist
COPY --from=build /app/packages/workflows/dist packages/workflows/dist
COPY --from=build /app/agents/dist agents/dist

WORKDIR /app/agents
USER node
# LiveKit's worker answers its health check here: 200 once registered with LiveKit, and its
# active jobs on /worker (src/main.ts, HEALTH_PORT).
EXPOSE 8081
CMD ["node", "dist/main.js", "start"]
