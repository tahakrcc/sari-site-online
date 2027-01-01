ARG SOURCE=compiled
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS compiled
WORKDIR /app
COPY backend/pom.xml backend/pom.xml
COPY backend/src backend/src
COPY --from=web /app/dist dist
ARG RENDER_GIT_COMMIT
RUN test -n "$RENDER_GIT_COMMIT" && echo "$RENDER_GIT_COMMIT" > dist/revision.txt && mvn -B -ntp -f backend/pom.xml clean package

FROM scratch AS tested
COPY backend/target/panel.jar /app/backend/target/panel.jar

FROM ${SOURCE} AS artifact
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=artifact /app/backend/target/panel.jar panel.jar
USER 10001:10001
ENV PORT=10000
EXPOSE 10000
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65","-Dstaging=true","-Ddb=jdbc:h2:mem:staging","-jar","panel.jar"]
