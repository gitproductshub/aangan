# Aangan website + panels (PWA). Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
# Where /api/v1/* is forwarded (fixed at build time). Default: the api service in docker-compose.
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=$API_ORIGIN
# The version people and the update check see, and the Sentry address of the website (public, optional).
ARG APP_VERSION=
ARG NEXT_PUBLIC_SENTRY_DSN=
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
# The shared validation schema (@aangan/validation, also used by the API).
COPY packages/validation packages/validation
RUN pnpm install --frozen-lockfile --filter @aangan/web
COPY apps/web apps/web
RUN APP_VERSION="${APP_VERSION:-local}" NEXT_PUBLIC_SENTRY_DSN="$NEXT_PUBLIC_SENTRY_DSN" pnpm --filter @aangan/web build

FROM node:22-alpine AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# The pages made on the server ask the API directly, also while running (not only the forwarding fixed at build time).
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=$API_ORIGIN
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# Icons and the offline page: Next leaves them out of "standalone".
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
# Never run as root inside the container (V5-24).
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/" > /dev/null || exit 1
CMD ["node", "apps/web/server.js"]
