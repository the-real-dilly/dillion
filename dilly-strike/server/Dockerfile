# Multi-arch (amd64/arm64) hardened Dockerfile for Dilly Strike Rust server
FROM rust:1.83-slim AS builder
# Build context is the repository root (shared crate dilly-core lives there):
#   docker build -f dilly-strike/server/Dockerfile .
WORKDIR /build
COPY dilly-core ./dilly-core
COPY dilly-strike/server/Cargo.toml dilly-strike/server/Cargo.lock* ./dilly-strike/server/
COPY dilly-strike/server/src ./dilly-strike/server/src
COPY dilly-strike/server/migrations ./dilly-strike/server/migrations
WORKDIR /build/dilly-strike/server
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /build/dilly-strike/server/target/release/dilly-strike-server /usr/local/bin/dilly-strike-server
USER 10001:10001
ENV PORT=8081
EXPOSE 8081
CMD ["dilly-strike-server"]
