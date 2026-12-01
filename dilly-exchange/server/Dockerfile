FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=builder /app/target/release/dilly-exchange-server /usr/local/bin/dilly-exchange-server
ENV PORT=8087
EXPOSE 8087
CMD ["dilly-exchange-server"]
