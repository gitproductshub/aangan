# CHANGES (log of what changed, newest first)

Format: date | phase | what changed | commit
Entries with phase "Owner rule" are owner decisions and win over the PDF (CLAUDE.md section 16).

2026-12-15 | Owner rule | 1) Branches: when a chat / session ends (all merged into main) its claude/... branch is deleted from GitHub; only the branch of the work in progress exists at any time. 2) Owner progress page: OWNER-STATUS.md in the repo root (simple Hinglish, no technical words), linked at the top of README.md, with overall % + progress bar + date, 12 Parts table (% + ✅ / 🔄 / ⏳), what is running now, what is built (with test links), next 3-5 jobs, what the owner must do (or "Kuch nahi"), links to every Testing PDF; updated and committed with PROGRESS.md at the end of every phase. Written in CLAUDE.md sections 13.7 and 17; OWNER-STATUS.md created | see git log

2026-12-15 | 1.5a | Input focus style (owner rule below) built in one place: design tokens `--fieldFocusLine` / `--fieldFocusRing` + one rule in global.css on `[data-field]` (TextField, new FieldBox component, login email and code boxes); a unit test fails if any input / textarea / select in the app is built without it; E2E test (tap + Tab, phone + desktop); Phase 1.5 owner OK | see git log

2026-12-15 | Owner rule | Input field focus style (UI): on click / tap / Tab the whole rounded outer border of the field turns brand colour (--brand), like the field's own shape; no inner square, the browser default outline on the inner input is off; keyboard (Tab) users get the same highlight, focus never disappears; built once in design tokens / component library so every input everywhere gets it (email, phone +91, OTP, search, dropdown, textarea, all panels and website); every future input uses this component; Testing PDF has a focus screenshot | see git log

2026-12-15 | 1.5 | Login: locked login screen (/login, phone + web, en / hi / gu, pixel-compared with the locked file), Email OTP login (code box = locked registration code box, captcha shown only when Cloudflare needs a tap), "Remember me" per point 26, locked Terms / Privacy dialog, logged-in page /app with the locked "Log out" button; API POST /auth/login/email, GET /auth/me, POST /auth/logout, httpOnly session + device cookies (only hashes stored), Super Admin setting `security.login_session` (backend, 2FA + change log); Super Admin / staff get no session until 2FA (1.10); API, unit and E2E tests (phone + desktop, real email code via a local test mail catcher) | see git log

2026-12-15 | Owner rule | V5 point 26 (Remember me session): ticked = 7 days sliding, 7 days unused = logout; not ticked = logout when browser / app closes (max 1 day); Super Admin / staff always 30 min idle logout, Remember me no effect; the days are a Super Admin setting (Master Control > Security > "Login session", 7 / 15 / 30 or any, 2FA confirm + change log), new value from the next login / refresh; device lock (V5-23) unchanged. Built in Phase 1.5 (backend setting now; screen after Super Admin login + 2FA, like Captcha). Owner also sent a new dev PDF v5 (point 25 update + point 26) to replace docs/Aangan-Panels-aur-Functionality-v5.pdf: the file did not reach the Claude Code session, so the repo PDF is not replaced yet (owner uploads it, steps given) | see git log

2026-12-15 | 1.4 | Owner tested Phase 1.4 on staging (real email OTP via Brevo, Turnstile, 15-minute lock) and said OK; PROGRESS Part 1 lines 13, 14 done (Overall 3%) | see git log

2026-12-15 | 1.4 (fix) | Staging bug: every database request failed with 500 ("permission denied to set role aangan_app") because on PostgreSQL 16+ (Supabase) the database user could not switch to the app role; new migration gives that right; readiness check tests the real path; CI job "Database tests (Supabase-like PostgreSQL)" runs all API + database tests as a non-superuser owner. Startup check: missing settings listed by name, database role, Brevo / SMTP login and Turnstile / reCAPTCHA secret checked at start; wrong = start stops (deploy fails, old version stays), provider not reachable = warning; values never logged | see git log

2026-12-15 | Owner rule | CI runs migrations and all database tests on a Supabase-like database (roles + row-level security, non-superuser owner) as well as plain PostgreSQL; both must pass on every PR (CLAUDE.md section 15) | see git log

2026-12-15 | Owner rule | On server start check every required Environment Variable; if one is missing or wrong the deploy fails and the log shows its clear name (never the value) | see git log

2026-12-15 | 1.4 (fix) | Email provider switch built (backend): Brevo SMTP adapter (smtp-relay.brevo.com, port 2525, STARTTLS) + own domain SMTP adapter; provider chosen in platform_settings `login.email_provider` (Super Admin only, fresh 2FA, change log); captcha and email share one provider-switch helper; staging env vars now BREVO_SMTP_LOGIN / BREVO_SMTP_KEY / BREVO_FROM (render.yaml); tests | see git log

2026-12-15 | Owner rule | Email: staging sends through Brevo SMTP on port 2525 (not Gmail; Render free blocks 587 / 465). Email provider is a switch like Captcha / Payment: Super Admin > Settings > Login aur OTP > "Email provider", with 2FA confirm + change log; keys only in Environment Variables. Live (Hostinger): email from the own domain (no-reply@...) with SPF / DKIM / DMARC, steps in Part 12. Owner gets exact Brevo account + SMTP key steps | see git log

2026-12-15 | 1.4 | Messaging / OTP Service: SMTP email adapter (owner's server), SMS / WhatsApp adapter shape only, OTP email en / hi / gu; OTP rules (6 digits, 5 min, 30 s, 5 per hour, 5 wrong = 15 min lock, hashes only, one-time proof); Captcha Service (Turnstile ON, reCAPTCHA backup OFF, provider in platform_settings, Super Admin switch with 2FA + change log, fails closed); tables otp_challenges + platform_settings with row-level security; /design "Email OTP test" box; tests; Testing PDF | see git log

2026-12-15 | Owner rule | Dev PDF replaced once with the version that has point 25; from now on the PDF is the fixed base and new changes come in chat and are logged here | see git log

2026-12-15 | Owner rule | Point 25: Captcha Service adapter (Turnstile ON, Google reCAPTCHA backup OFF), Super Admin "Captcha provider" (Turnstile / reCAPTCHA / Off) with 2FA + change log, keys only in Environment Variables; Email OTP through owner's own SMTP server (SMTP adapter) | see git log

2026-12-15 | 1.3 | Design system: tokens file from the locked UI, fonts self-hosted, components (button, icon button, card, form field, table, chip / tag / badge, toast, skeleton, empty screen, pagination, back-to-top, language button + menu, theme button, option chooser, logo), language files en / hi / gu, Light / Dark / Auto, text size; `/design` page; unit + E2E tests; Testing PDF | see git log

2026-12-15 | 1.2 | Database (PostgreSQL + Prisma 7): members, devices, sessions, consents, audit log; row-level security (own rows, Super Admin, system; staff none yet), append-only consents/audit, fixed role; verified TLS; migrations on start; health/ready check; CI on plain PostgreSQL + Supabase-like check; staging live: Vercel + Render + Supabase; Testing PDF | see git log

2026-12-15 | 1.2 | CLAUDE.md section 14 (no paid plans till Part 12, green-CI merge only, Dependabot rules, new-chat rule); Dependabot: weekly single grouped PR, majors/non-LTS ignored, auto-merge after all checks green; closed Node 25 PRs #3, #4 | see git log

2026-12-15 | 1.1 | CI rules (CLAUDE.md section 13): parallel fast checks + caches, @pr E2E (Playwright, phone + desktop), nightly full E2E + Docker, docs-only skip, 1 retry + quarantine, 15 min timeouts; lockfile re-made under 7-day rule | see git log

2026-12-15 | 1.1 | Project setup: apps/api (NestJS, /api/v1, docs, health, security headers, CORS, validation, rate limit), apps/web (Next.js), Dockerfiles + compose, CI (lint, types, tests, knip, build, Docker), security scans (gitleaks, Semgrep, pnpm audit, Dependabot), supply-chain settings, Testing PDF | see git log

2026-12-15 | Planning | CLAUDE.md section 12 + sections 2, 7, 9: owner's way of working (self-check, model only when needed, link + 3-5 steps, Claude Code merges to main) | see git log

2026-12-15 | Planning | PROGRESS.md: checklists for all 12 parts from PDF v5 (with section numbers) + Part 1 (Base) plan in 12 small phases; DECISIONS.md: first technical decisions | see git log
