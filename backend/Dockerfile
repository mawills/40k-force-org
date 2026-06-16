# Production image: builds the frontend, builds the backend, then ships a single
# slim runtime where Axum serves both the API and the static React bundle.

# 1. Build the React static bundle.
FROM node:23-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/yarn.lock* ./
RUN corepack enable && yarn install --frozen-lockfile || yarn install
COPY frontend/ ./
RUN yarn build

# 2. Build the Rust binary.
FROM rust:slim-bookworm AS backend
RUN apt-get update \
    && apt-get install -y --no-install-recommends pkg-config libssl-dev ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/Cargo.toml ./
RUN mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release && rm -rf src
COPY backend/ ./
RUN touch src/main.rs && cargo build --release

# 3. Runtime.
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend /app/target/release/space-wolves-force-org /usr/local/bin/app
COPY --from=backend /app/migrations ./migrations
COPY --from=frontend /frontend/dist ./static
ENV STATIC_DIR=/app/static
EXPOSE 8080
CMD ["app"]
