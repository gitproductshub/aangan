# Aangan API. Build from the repo root: docker build -f apps/api/Dockerfile .
# Runs the same on Render (staging) and on the own server with Docker (live), no code change.
FROM node:22-alpine AS base
# The image already has libssl, which the Prisma migration engine needs.
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
# The shared validation schema (@aangan/validation, also used by the website).
COPY packages/validation packages/validation

# Compile TypeScript (and generate the database client) with all dependencies.
FROM base AS build
RUN pnpm install --frozen-lockfile --filter @aangan/api
COPY apps/api apps/api
RUN pnpm --filter @aangan/api build

# Only production dependencies, exactly as in the lockfile.
FROM base AS deps
RUN pnpm install --frozen-lockfile --prod --filter @aangan/api

FROM node:22-alpine AS run
ENV NODE_ENV=production PORT=4000
WORKDIR /repo
COPY --from=deps --chown=node:node /repo/node_modules ./node_modules
COPY --from=deps --chown=node:node /repo/apps/api/node_modules ./apps/api/node_modules
COPY --chown=node:node apps/api/package.json apps/api/prisma.config.ts ./apps/api/
COPY --chown=node:node apps/api/prisma ./apps/api/prisma
COPY --chown=node:node apps/api/data ./apps/api/data
COPY --from=deps --chown=node:node /repo/packages/validation ./packages/validation
COPY --from=build --chown=node:node /repo/apps/api/dist ./apps/api/dist
WORKDIR /repo/apps/api
# The version /health/ready names. Empty = the host names it (Render: RENDER_GIT_COMMIT).
ARG APP_VERSION=
RUN printf '%s' "$APP_VERSION" > /repo/VERSION
# Never run as root inside the container (V5-24).
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" > /dev/null || exit 1
# Apply pending database migrations (always backward-compatible, V5-19), then start.
# When this start fails, Render keeps the old version and does not try again: a new commit under apps/api starts the next try.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && V=$(cat /repo/VERSION) && if [ -n \"$V\" ]; then export APP_VERSION=$V; fi && exec node dist/main.js"]
