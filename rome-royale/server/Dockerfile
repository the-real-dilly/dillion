# Multi-arch (amd64/arm64) hardened Dockerfile for Imperium Royale Rust server
FROM rust:1.83-slim AS builder
# Build context is the repository root (shared crate dilly-core lives there):
#   docker build -f rome-royale/server/Dockerfile .
WORKDIR /build
COPY dilly-core ./dilly-core
COPY rome-royale/server/Cargo.toml rome-royale/server/Cargo.lock* ./rome-royale/server/
COPY rome-royale/server/src ./rome-royale/server/src
WORKDIR /build/rome-royale/server
RUN cargo build --release

FROM debian:bookworm-slim
RUN groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /build/rome-royale/server/target/release/rome-royale-server /usr/local/bin/rome-royale-server
USER 10001:10001
ENV PORT=8085
EXPOSE 8085
CMD ["rome-royale-server"]
