# syntax=docker/dockerfile:1.7

FROM node:24.15.0-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
WORKDIR /app
RUN corepack enable
ARG NPM_REGISTRY=https://registry.npmmirror.com/
RUN pnpm config set registry "$NPM_REGISTRY" \
  && pnpm config set store-dir /pnpm/store \
  && pnpm config set fetch-retries 5 \
  && pnpm config set fetch-retry-factor 2 \
  && pnpm config set fetch-retry-mintimeout 10000 \
  && pnpm config set fetch-retry-maxtimeout 120000 \
  && pnpm config set fetch-timeout 600000

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY packages/ai-chat-contract/package.json packages/ai-chat-contract/package.json
COPY packages/ai-chat/package.json packages/ai-chat/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY packages/assistant-shell/package.json packages/assistant-shell/package.json
COPY packages/local-https/package.json packages/local-https/package.json
COPY packages/nl2sql/package.json packages/nl2sql/package.json
COPY packages/ui/package.json packages/ui/package.json
COPY packages/workbench-examples/package.json packages/workbench-examples/package.json
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
COPY apps/assistant-web/package.json apps/assistant-web/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --ignore-scripts

FROM deps AS backend-build
COPY . .
RUN NODE_ENV=production \
  PORT=13333 \
  HOST=127.0.0.1 \
  LOG_LEVEL=info \
  APP_KEY=0123456789abcdef0123456789abcdef \
  APP_URL=http://127.0.0.1:13333 \
  SESSION_DRIVER=memory \
  DB_HOST=127.0.0.1 \
  DB_PORT=5432 \
  DB_USER=build \
  DB_PASSWORD=build \
  DB_DATABASE=build \
  pnpm --filter ./apps/backend exec node ace build --package-manager=pnpm

FROM deps AS backend-deps
COPY packages/ai-chat-contract packages/ai-chat-contract
COPY packages/local-https packages/local-https
RUN pnpm deploy --legacy --filter=./apps/backend --prod --ignore-scripts /tmp/backend-runtime

FROM node:24.15.0-bookworm-slim AS backend
ENV NODE_ENV=production
RUN apt-get update \
  && apt-get install --no-install-recommends -y bash bubblewrap python3 ripgrep socat \
  && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.7.12 /uv /uvx /usr/local/bin/
COPY --from=backend-build /app/apps/backend/build /app
COPY --from=backend-deps /tmp/backend-runtime/node_modules /app/node_modules
RUN install -d -m 700 -o node -g node /app/log/backend /app/storage/media /data/pi/skills
WORKDIR /app
USER node
EXPOSE 13333
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:13333/api/v1/health/ready').then(r=>r.ok?process.exit(0):process.exit(1)).catch(()=>process.exit(1))"
CMD ["node", "docker-entrypoint.js"]

FROM deps AS frontend-build
ARG VITE_API_URL=
ARG VITE_PUBLIC_URL
ARG VITE_TURNSTILE_SITE_KEY=
ARG VITE_API_DOCS_URL=
ARG VITE_PLATFORM_NAME=
ARG VITE_PLATFORM_TAGLINE=
ARG VITE_REPOSITORY_URL=
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_PUBLIC_URL=$VITE_PUBLIC_URL
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY
ENV VITE_API_DOCS_URL=$VITE_API_DOCS_URL
ENV VITE_PLATFORM_NAME=$VITE_PLATFORM_NAME
ENV VITE_PLATFORM_TAGLINE=$VITE_PLATFORM_TAGLINE
ENV VITE_REPOSITORY_URL=$VITE_REPOSITORY_URL
COPY . .
RUN test -n "$VITE_PUBLIC_URL" && pnpm --filter ./apps/frontend build

FROM nginxinc/nginx-unprivileged:1.29-alpine AS frontend
COPY docker/nginx/00-access.conf /etc/nginx/conf.d/00-access.conf
COPY docker/nginx/security-headers.inc /etc/nginx/conf.d/security-headers.inc
COPY docker/nginx/spa-common.inc /etc/nginx/conf.d/spa-common.inc
COPY --from=frontend-build /app/apps/frontend/dist /usr/share/nginx/html
COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 18080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:18080/index.html || exit 1
CMD ["nginx", "-g", "daemon off;"]

FROM deps AS assistant-web-build
ARG VITE_API_URL=
ARG VITE_TURNSTILE_SITE_KEY=
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY
COPY . .
RUN pnpm --filter ./apps/assistant-web build

FROM nginxinc/nginx-unprivileged:1.29-alpine AS assistant-web
ENV EMBED_FRAME_ANCESTORS="'self'"
ENV NGINX_ENVSUBST_FILTER="^EMBED_FRAME_ANCESTORS$"
COPY docker/nginx/00-access.conf /etc/nginx/conf.d/00-access.conf
COPY docker/nginx/security-headers.inc /etc/nginx/conf.d/security-headers.inc
COPY docker/nginx/spa-common.inc /etc/nginx/conf.d/spa-common.inc
COPY --from=assistant-web-build /app/apps/assistant-web/dist /usr/share/nginx/html
COPY apps/assistant-web/nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 18080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:18080/index.html || exit 1
CMD ["nginx", "-g", "daemon off;"]
