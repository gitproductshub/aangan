# Aangan

Real-estate platform (public website + 7 panels, one PWA). Rules: `CLAUDE.md`. Progress: `PROGRESS.md`.

## Layout
- `apps/web`: website + panels (Next.js, TypeScript, PWA)
- `apps/api`: backend API (NestJS, TypeScript), every route under `/api/v1`, docs at `/api/v1/docs`
- `design-reference/`: locked UI, `docs/`: functionality PDFs, `testing/`: Testing PDFs

## Commands (Node 22, pnpm 10)
- `pnpm install`
- `pnpm dev:api` / `pnpm dev:web`
- `pnpm check`: lint + types + tests + dead-code check (knip)
- `pnpm build`
- `docker compose up --build`: run everything with Docker
