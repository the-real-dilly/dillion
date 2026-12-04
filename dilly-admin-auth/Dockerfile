# Multi-stage hardened Spring Boot 3.4 + Java 21 container for Locked-Down Admin Control Plane
# Runs as non-root UID 10001. NEVER expose on public Ingress — access via port-forward/VPN/SSH tunnel.
# Debian trixie base: ships OpenJDK 21 for amd64/arm64/armv7 (eclipse-temurin:21 has no linux/arm/v7).
FROM debian:trixie-slim AS builder
RUN apt-get update \
    && apt-get install -y --no-install-recommends openjdk-21-jdk-headless maven \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests package

FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends openjdk-21-jre-headless \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly
WORKDIR /app
COPY --from=builder /build/target/dilly-admin-auth-server.jar /app/dilly-admin-auth-server.jar
USER 10001:10001
ENV PORT=8089
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8089
ENTRYPOINT ["sh", "-c", "exec java ${JAVA_OPTS:--XX:+UseContainerSupport -XX:MaxRAMPercentage=70.0} -jar /app/dilly-admin-auth-server.jar"]
