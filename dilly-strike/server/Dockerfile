# Multi-arch (amd64/arm64) hardened Dockerfile for Dilly Strike Rust server
FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /app/target/release/dilly-strike-server /usr/local/bin/dilly-strike-server
USER 10001:10001
ENV PORT=8081
EXPOSE 8081
CMD ["dilly-strike-server"]
