# Multi-arch (amd64/arm64) hardened Dockerfile for Dilly ID Spring Boot Auth & Cloud Sync Server
FROM maven:3.9-eclipse-temurin-21 AS builder
WORKDIR /app
COPY pom.xml ./
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-jammy
RUN groupadd --gid 10001 dilly \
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
