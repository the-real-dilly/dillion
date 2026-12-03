# Multi-arch (amd64/arm64) hardened Dockerfile for Dilly Hub Rust server
FROM rust:1.83-slim AS builder
# Build context is the repository root (shared crate dilly-core lives there):
#   docker build -f dilly-hub/server/Dockerfile .
WORKDIR /build
COPY dilly-core ./dilly-core
COPY dilly-hub/server/Cargo.toml dilly-hub/server/Cargo.lock* ./dilly-hub/server/
COPY dilly-hub/server/src ./dilly-hub/server/src
WORKDIR /build/dilly-hub/server
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /build/dilly-hub/server/target/release/dilly-hub-server /usr/local/bin/dilly-hub-server
USER 10001:10001
ENV PORT=8083
EXPOSE 8083
CMD ["dilly-hub-server"]
