FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
COPY --from=builder /app/target/release/rome-royale-server /usr/local/bin/rome-royale-server
ENV PORT=8085
EXPOSE 8085
CMD ["rome-royale-server"]
