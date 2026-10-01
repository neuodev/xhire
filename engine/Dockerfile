# check=skip=FromPlatformFlagConstDisallowed
#
# The engine image (a Temporal worker) that Cloudflare Containers runs. Built from this
# directory:
# `pnpm --filter @xhire/engine image:build`.
#
# Cloudflare only runs linux/amd64. The build stage runs natively on the host
# ($BUILDPLATFORM) and cross-compiles, which Go does without QEMU; only the runtime stage
# is pinned to amd64.

FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build

WORKDIR /src

# Split from the source copy so modules are only re-downloaded when the manifests change.
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY . .

# CGO_ENABLED=0 gives a fully static binary, so the runtime image needs no libc.
# -trimpath and -ldflags="-s -w" drop local paths and debug symbols: a smaller image
# means a faster pull on a cold container start.
ENV CGO_ENABLED=0 GOOS=linux GOARCH=amd64
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go build -trimpath -ldflags="-s -w" -o /out/engine .

# distroless/static: CA certificates (for TLS to Temporal and LLM APIs), tzdata and a
# non-root user, and nothing else — no shell, no package manager. Cold start is on the
# critical path of every engine wake, so the image optimises for size.
FROM --platform=linux/amd64 gcr.io/distroless/static-debian12:nonroot

COPY --from=build /out/engine /engine

USER nonroot:nonroot
ENTRYPOINT ["/engine"]
