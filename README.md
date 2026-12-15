# Aangan

**Owner ke liye: [kaam kahan tak pahuncha (OWNER-STATUS.md)](OWNER-STATUS.md)**

Real-estate platform (public website + 7 panels, one PWA). Rules: `CLAUDE.md`. Progress: `PROGRESS.md`.

## Layout
- `apps/web`: website + panels (Next.js, TypeScript, PWA)
- `apps/api`: backend API (NestJS, TypeScript), every route under `/api/v1`, docs at `/api/v1/docs`
- `design-reference/`: locked UI, `docs/`: functionality PDFs, `testing/`: Testing PDFs

## Commands (Node 22, pnpm 10)
- `pnpm install`
- `docker compose up -d postgres` then `DATABASE_URL=postgresql://postgres:devpass@localhost:5432/aangan DATABASE_SSL=off pnpm --filter @aangan/api db:migrate` (local database)
- `pnpm dev:api` / `pnpm dev:web`
- `pnpm check`: lint + types + tests + dead-code check (knip)
- `pnpm build`
- `docker compose up --build`: run everything with Docker (database, API, website on http://localhost:3000)
- `pnpm e2e:pr` / `pnpm e2e:full`: Playwright E2E (needs the database and `pnpm build`)
