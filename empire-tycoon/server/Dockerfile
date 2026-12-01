FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=builder /app/target/release/empire-tycoon-server /usr/local/bin/empire-tycoon-server
ENV PORT=8086
EXPOSE 8086
CMD ["empire-tycoon-server"]
