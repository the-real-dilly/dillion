# Multi-arch (amd64/arm64) hardened Dockerfile for Empire Tycoon Rust server
FROM rust:1.83-slim AS builder
# Build context is the repository root (shared crate dilly-core lives there):
#   docker build -f empire-tycoon/server/Dockerfile .
WORKDIR /build
COPY dilly-core ./dilly-core
COPY empire-tycoon/server/Cargo.toml empire-tycoon/server/Cargo.lock* ./empire-tycoon/server/
COPY empire-tycoon/server/src ./empire-tycoon/server/src
WORKDIR /build/empire-tycoon/server
RUN cargo build --release

FROM debian:bookworm-slim
RUN groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /build/empire-tycoon/server/target/release/empire-tycoon-server /usr/local/bin/empire-tycoon-server
USER 10001:10001
ENV PORT=8086
EXPOSE 8086
CMD ["empire-tycoon-server"]
