# Multi-arch (amd64/arm64/armv7) hardened Dockerfile for Dilly ID Spring Boot Auth & Cloud Sync Server
# Debian trixie base: ships OpenJDK 21 for every arch incl. 32-bit armhf Raspberry Pi OS
# (eclipse-temurin:21 has no linux/arm/v7 images).
FROM debian:trixie-slim AS builder
RUN apt-get update \
    && apt-get install -y --no-install-recommends openjdk-21-jdk-headless maven \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY pom.xml ./
COPY src ./src
RUN mvn -B -DskipTests package

FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends openjdk-21-jre-headless \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 dilly \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly \
    && mkdir -p /data && chown 10001:10001 /data
WORKDIR /app
COPY --from=builder /app/target/dilly-auth-server.jar /app/dilly-auth-server.jar
USER 10001:10001
ENV PORT=8088 \
    SPRING_DATASOURCE_URL="jdbc:h2:file:/data/dilly-auth;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;AUTO_RECONNECT=TRUE" \
    JAVA_OPTS="-XX:MaxRAMPercentage=75.0 -Djava.security.egd=file:/dev/./urandom"
EXPOSE 8088
VOLUME ["/data"]
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/dilly-auth-server.jar"]
