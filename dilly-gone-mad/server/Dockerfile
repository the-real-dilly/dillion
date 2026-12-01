# Multi-arch (amd64/arm64) hardened Dockerfile for Dilly Gone Mad Rust server
FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /app/target/release/dilly-gone-mad-server /usr/local/bin/dilly-gone-mad-server
USER 10001:10001
ENV PORT=8082
EXPOSE 8082
CMD ["dilly-gone-mad-server"]
