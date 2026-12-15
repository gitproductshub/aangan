# Aangan API. Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/

# Compile TypeScript with all dependencies.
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
COPY --chown=node:node apps/api/package.json ./apps/api/
COPY --from=build --chown=node:node /repo/apps/api/dist ./apps/api/dist
WORKDIR /repo/apps/api
# Never run as root inside the container (V5-24).
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" > /dev/null || exit 1
CMD ["node", "dist/main.js"]
