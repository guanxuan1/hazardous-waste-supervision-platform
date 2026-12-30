# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS portal
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --no-audit --no-fund
COPY frontend/ ./
COPY driver/ /build/driver/
RUN npm run build && test -s dist/index.html && test -s dist/driver/index.html && test -s dist/assets/logo.svg

FROM node:22-bookworm-slim AS ims
WORKDIR /build/ims
COPY ims/package.json ims/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --no-audit --no-fund
COPY ims/ ./
COPY backend/waste-regulation/src/main/resources/demo/dongguan-routes.json /build/backend/waste-regulation/src/main/resources/demo/dongguan-routes.json
COPY frontend/src/components/ /build/frontend/src/components/
RUN ln -s /build/ims/node_modules /build/frontend/node_modules
RUN npm run build && test -s dist/index.html && test -d dist/assets

FROM eclipse-temurin:21-jdk-noble AS api
WORKDIR /build/backend
# The wrapper verifies the pinned ZIP checksum. Without unzip it switches to tar.gz.
RUN apt-get update && apt-get install -y --no-install-recommends unzip curl
COPY backend/ ./
RUN --mount=type=cache,target=/root/.m2 \
    sed -i 's/\r$//' mvnw && sh mvnw --batch-mode --no-transfer-progress clean package \
    && test -s waste-bootstrap/target/waste-bootstrap.jar

FROM eclipse-temurin:21-jre-noble
WORKDIR /opt/waste
RUN if ! command -v curl; then apt-get update && apt-get install -y --no-install-recommends curl; fi \
    && command -v grep && install -d -m 0750 -o 10001 -g 10001 /var/lib/waste
COPY --from=portal /build/frontend/dist/ ./frontend/dist/
COPY --from=ims /build/ims/dist/ ./ims/dist/
COPY --from=api /build/backend/waste-bootstrap/target/waste-bootstrap.jar ./waste-bootstrap.jar
ENV WASTE_INITIAL_DIR=/var/lib/waste/private
USER 10001:10001
EXPOSE 8791
ENTRYPOINT ["java","-jar","/opt/waste/waste-bootstrap.jar",\
            "--waste.portal=/opt/waste/frontend/dist","--waste.ims=/opt/waste/ims/dist",\
            "--waste.db=/var/lib/waste/supervision.sqlite3","--waste.container=true",\
            "--server.address=0.0.0.0","--server.port=8791"]
