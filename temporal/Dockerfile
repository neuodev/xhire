# A single-container Temporal server, built from this module so it carries our fork of
# auto-scaled-workers (the cloudflare-container compute provider): the local stack's, and the
# VPS's (infra/vps/compose.yaml).
#
# Nothing forces an architecture here. Locally, TARGETARCH is left to Docker, so an arm64 Mac
# gets a native build with no QEMU in the way. For the VPS, `pnpm temporal image:build` asks
# for linux/amd64, and Go cross-compiles it from the build platform, still without QEMU; then
# `pnpm temporal image:push` puts it in Cloudflare's registry, tagged with package.json's
# version, which infra/ reads.

FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build

WORKDIR /src

# Split from the source copy so the module graph is only re-resolved when the manifests
# change. Temporal's dependency tree is large and this is by far the slowest step.
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY . .

# CGO_ENABLED=0 gives a static binary. It also decides the SQLite story: the sqlite
# plugin is modernc.org/sqlite, pure Go, so persistence still works with no libc.
#
# The cache mounts keep the module and compiler caches between builds, which turns a
# rebuild after a one-line change from minutes into seconds.
ARG TARGETARCH
ENV CGO_ENABLED=0 GOOS=linux
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/temporal-server .

FROM alpine:3.22

# Alpine rather than the distroless base engine/Dockerfile uses. That image optimises for
# cold start, which is on the critical path for every worker wake; this one optimises for
# being poked at — `docker exec` for a shell, and busybox wget for the HEALTHCHECK below.
#
# /data belongs to the image even though compose sets the SQLite paths: a named volume
# copies the ownership of the directory it mounts over, and without this it would be
# root-owned and unwritable by the temporal user.
RUN adduser -D -u 10001 temporal \
    && mkdir -p /data \
    && chown temporal:temporal /data

COPY --from=build /out/temporal-server /usr/local/bin/temporal-server

# Config, persistence settings and environment all come from the root docker-compose.yml;
# this image only carries the binary.

# 7233 gRPC (SDK clients, the temporal CLI), 7243 HTTP API.
EXPOSE 7233 7243

USER temporal

# The schema is created on first boot by the sqlite plugin (`setup: true` in the compose
# config), so the server answers late on a cold volume — hence the long start period.
# system-info needs no token: Temporal always allows it, even with an authorizer.
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=12 \
    CMD wget -qO- http://127.0.0.1:7243/api/v1/system-info >/dev/null || exit 1

ENTRYPOINT ["temporal-server"]
CMD ["start"]
