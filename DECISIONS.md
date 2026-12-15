# DECISIONS (approved after the PDF; these win over the PDF)

Format: date, decision, who approved.

## Approved before development (all are also inside docs/Aangan-Panels-aur-Functionality-v5.pdf)
- 2026-12-11 Agreement system everywhere members share property/project/customer/work (V4 points 1-7). Owner.
- 2026-12-12 Owner gets rotating broker list (V4 point 8). Owner.
- 2026-12-12 Super Admin "Aangan ki apni property" with saved/draft and 3 publish options (V4 point 9). Owner.
- 2026-12-12 No password: Google + Email OTP; 2FA for admin/staff; speed targets; scalable architecture;
  knip dead-code cleanup; free hosting in development, Hostinger KVM 2 Mumbai after (V4 point 10). Owner.
- 2026-12-12 Push notifications for all roles (V4 point 11). Owner.
- 2026-12-12 API versioning /api/v1 (V4 point 12). Frontend easy to replace: tokens/components/screens (V4 point 13). Owner.
- 2026-12-12 Development method: design-reference, CLAUDE.md, PROGRESS.md, small phases, 2-try rule (V4 point 14). Owner.
- 2026-12-15 PROGRESS.md with overall % and fixed weights (V5 point 15). Owner.
- 2026-12-15 Testing PDF after every phase (V5 point 16). Owner.
- 2026-12-15 Payment Service with adapters UPI (QR) / Razorpay / Cashfree, switch from Super Admin (V5 point 17). Owner.
- 2026-12-15 UPI QR startup mode, UTR + 24-hour provisional plan, locked (V5 point 18). Owner.
- 2026-12-15 PWA silent auto-update, min-version check, zero-downtime deploy (V5 point 19). Owner.
- 2026-12-15 Messaging/OTP Service with adapters; phone OTP later (V5 point 20). Owner.
- 2026-12-15 One person, one demo rules (V5 point 21). Owner.
- 2026-12-15 Everything real from day one (real Google login, email OTP, database, storage, push); no mock/demo shortcuts; ask owner for IDs/keys with exact steps, paste only in hosting Environment Variables (CLAUDE.md section 11). Owner.
- 2026-12-15 Demo expired: login -> plan + payment screen, data kept (V5 point 22). Owner.
- 2026-12-15 Device lock: 1 phone + 1 computer for business roles, auto logout old device, 2FA ON/OFF per role by Super Admin, always ON for admin/staff (V5 point 23). Owner.
- 2026-12-15 Advance security table, applied in every phase (V5 point 24). Owner.
- 2026-12-15 Owner's way of working (CLAUDE.md section 12): Claude Code self-checks each phase against PDF +
  DECISIONS.md; only one-line business questions; model change asked only when really needed; end of phase = test
  link + 3-5 steps, next phase after "OK"; Claude Code does branch + merge to main itself; stop only for accounts/keys. Owner.
- 2026-12-15 CI rules (CLAUDE.md section 13): fast checks under 8 min, PR E2E only @pr flows (phone + desktop), full
  E2E nightly / before release (non-blocking), no Android emulator, 15 min job timeout, docs-only changes skip tests,
  flaky = 1 retry then quarantine + note here, delete branch after merge, one work branch at a time. Owner.
- 2026-12-15 No paid plans/features until Part 12, no cost questions before then; free alternatives chosen by
  Claude Code. Merge to main only with all CI checks green. Dependabot: only Node LTS, weekly, one grouped PR,
  majors and non-LTS ignored, handled by Claude Code. New-chat rule with fixed message (CLAUDE.md section 14). Owner.
- 2026-12-15 GitHub Pro: not now (owner). Branch protection stays replaced by the PR + green-CI rule.
- 2026-12-15 Super Admin Payment Settings screen approved: design-reference/SuperAdmin-Payment-Settings.html. Owner.

## Not now (Phase 2 / later, do not build)
- WhatsApp-bot property listing.
- Connecting MSG91 or any SMS/WhatsApp OTP provider (only the adapter architecture now).
- Demo invite-code-only mode as default (owner said no).

## Technical decisions (Claude Code writes here, with reason)
- 2026-12-15 One repo with 2 apps (frontend `apps/web` Next.js, backend `apps/api` NestJS) + shared packages,
  managed with pnpm workspaces. Reason: one place for code, tests and CI; frontend and backend still fully separate (V4-13).
- 2026-12-15 Base work order: setup -> database -> design tokens/components -> OTP service -> login -> Google -> registration
  -> dashboard shell -> settings -> device lock + 2FA -> PWA -> security pass (see PROGRESS.md, Part 1 plan).
  Reason: each step needs the one before it; keys are asked only when that step starts (CLAUDE.md section 11).
- 2026-12-15 Agreement (samjhauta) engine is built inside Part 5 (Broker), the first panel where two members share;
  Customer "Broker se becho" and "Mere liye listing daalo" use it and are ticked after it exists. Reason: build order (CLAUDE.md section 6).
- 2026-12-15 Push notification system is counted in Part 10 (as per V5-15 weights); user-side "Madad / Problem batao"
  is counted in Part 9 (needs the support inbox). Reason: fixed weights in V5-15.
- 2026-12-15 Backend: NestJS 12 (ESM modules), tests with Vitest (+ SWC so NestJS decorators work), build with tsc.
  Frontend: Next.js 16 (App Router, `output: standalone` for Docker), React 19, tests with Vitest + Testing Library.
  TypeScript 6.0 (TypeScript 7 is not yet supported by the lint tools). Node 22 LTS, pnpm 10. Reason: current stable versions.
- 2026-12-15 API docs (OpenAPI/Swagger) at `/api/v1/docs`: on in development and staging, off on live unless switched on.
  Reason: V4-12 wants docs; hiding them on live gives attackers less information (V5-24).
- 2026-12-15 GitHub "secret scanning" and "CodeQL" need a paid GitHub plan on a private repo. Replaced with free tools
  that do the same job in CI: gitleaks (secrets, full git history) and Semgrep (code security scan), plus `pnpm audit`.
  Dependabot (free) is on. Reason: V5-24 "Code" row, free plans during development.
- 2026-12-15 Branch protection on a private repo needs GitHub Pro. Until then Claude Code never pushes to main directly:
  only pull request -> all CI checks green -> merge (CLAUDE.md section 12). Owner asked on 15 Dec 2026 whether to buy GitHub Pro.
- 2026-12-15 Docker: API and web each have a Dockerfile (non-root user, health check); `docker-compose.yml` runs both.
  GitHub Actions pinned to exact versions (commit SHA), updated by Dependabot. Reason: V3-12, V5-24.
- 2026-12-15 CI layout: `ci.yml` (lint+knip, typecheck, unit tests, build, and on PRs the @pr E2E; all parallel),
  `security.yml` (gitleaks, Semgrep, pnpm audit; parallel, so it does not slow CI), `nightly.yml` (full E2E +
  quarantined unit tests + Docker image builds with health check). Docker builds moved to nightly because they are
  not in the "fast checks" list. E2E with Playwright 1.65 in `e2e/` (Chromium only; phone = Pixel 7 at 390px).
- 2026-12-15 Supply chain: pnpm `minimumReleaseAge` 7 days, `blockExoticSubdeps`, `trustPolicy: no-downgrade` (Semgrep
  findings). Lockfile re-made under these rules, so a few packages moved to the newest version older than 7 days
  (helmet 8.3 instead of 9.0, eslint 10.16, knip 6.53, typescript-eslint 8.75). `undici-types@6.21.0` excluded from
  the trust check: checked by hand, a real Node.js undici release (pulled in by @types/node 22) without provenance.

## Suggestions (not approved, do not build)
