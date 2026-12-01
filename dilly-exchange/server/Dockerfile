# Multi-arch (amd64/arm64) hardened Dockerfile for Dilly Exchange (DX) Rust server
FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /app/target/release/dilly-exchange-server /usr/local/bin/dilly-exchange-server
USER 10001:10001
ENV PORT=8087
EXPOSE 8087
CMD ["dilly-exchange-server"]
