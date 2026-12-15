# Aangan API. Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @aangan/api
COPY apps/api apps/api
RUN pnpm --filter @aangan/api build \
  && pnpm --filter @aangan/api deploy --legacy --prod /out \
  && cp -r apps/api/dist /out/dist

FROM node:22-alpine AS run
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Never run as root inside the container (V5-24).
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" > /dev/null || exit 1
CMD ["node", "dist/main.js"]
