# Multi-stage hardened Spring Boot 3.4 + Java 21 container for Locked-Down Admin Control Plane
# Runs as non-root UID 10001. NEVER expose on public Ingress — access via port-forward/VPN/SSH tunnel.
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -g 10001 -S dilly && adduser -u 10001 -S dilly -G dilly
WORKDIR /app
COPY --from=builder /build/target/dilly-admin-auth-server.jar /app/dilly-admin-auth-server.jar
USER 10001:10001
ENV PORT=8089
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8089
ENTRYPOINT ["sh", "-c", "exec java ${JAVA_OPTS:--XX:+UseContainerSupport -XX:MaxRAMPercentage=70.0} -jar /app/dilly-admin-auth-server.jar"]
