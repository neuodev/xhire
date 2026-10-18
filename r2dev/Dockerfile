# r2dev's image, for the local stack only (docker-compose.yml builds and runs it). Built from
# the repository root, so the workspace package it imports (@xhire/common) is in context.
#
# Alpine: r2dev has no native dependency, and Node's built-in node:sqlite reads Miniflare's
# index.

# Only r2dev and the workspace packages it depends on, split into manifests (json/) and
# sources (full/) so dependencies install in a layer that sources do not invalidate.
FROM node:24-alpine AS prune
WORKDIR /app
COPY . .
RUN npx -y turbo@2.11.5 prune @xhire/r2dev --docker

FROM node:24-alpine AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir=/pnpm-store
COPY --from=prune /app/out/full/ ./
RUN pnpm turbo run build --filter=@xhire/r2dev

# Production dependencies only, plus the compiled output.
FROM node:24-alpine
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production
RUN corepack enable
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml /app/out/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --store-dir=/pnpm-store
COPY --from=build /app/packages/common/dist packages/common/dist
COPY --from=build /app/r2dev/dist r2dev/dist

WORKDIR /app/r2dev
EXPOSE 9100
CMD ["node", "dist/main.js"]
