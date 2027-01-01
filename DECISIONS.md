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
- 2026-12-15 Portability: same code on Supabase and on plain PostgreSQL in Docker; Supabase-only migration parts only
  if the role exists; CI tests on plain PostgreSQL; storage via S3-compatible adapter; no Supabase-specific feature in
  app code (CLAUDE.md section 15). Owner.
- 2026-12-15 Super Admin Payment Settings screen approved: design-reference/SuperAdmin-Payment-Settings.html. Owner.
- 2026-12-15 Captcha (V5 point 25): Captcha Service with adapters (like Payment / OTP). Cloudflare Turnstile ON now;
  Google reCAPTCHA adapter built and kept OFF as backup. Super Admin > Master Control > Security > "Captcha provider"
  (Turnstile / Google reCAPTCHA / Off) with 2FA confirm + change log, screen only from locked components. Keys only
  in Environment Variables. A new provider later = only a new adapter. Owner.
- 2026-12-15 Email OTP (V5 point 25): owner's own SMTP server through the SMTP email adapter; no separate free email
  account. SMTP host / port / user / password only in Render Environment Variables (Claude Code gives the steps). Owner.
- 2026-12-15 Dev PDF is the fixed base from now on (replaced once with the point 25 version); new changes come in chat
  and are logged in CHANGES.md with the date; a CHANGES.md owner rule wins over the PDF (CLAUDE.md section 16). Owner.
- 2026-12-15 Email provider (owner rule, CHANGES.md): staging sends email through Brevo SMTP on port 2525 (not Gmail,
  because Render free blocks 587 / 465). The email provider is a switch like Captcha / Payment: Super Admin > Settings >
  Login aur OTP > "Email provider", with 2FA confirm + change log; keys only in Environment Variables. Live (Hostinger):
  email goes from the own domain (no-reply@...) with SPF / DKIM / DMARC; the steps are given in Part 12. This replaces
  the "owner's own SMTP server on staging" line above (the own-server adapter stays, for live). Owner.
- 2026-12-15 CI on two databases (owner rule, CHANGES.md): every PR runs migrations and all database tests on plain
  PostgreSQL AND on a Supabase-like database (roles + row-level security); both must pass (CLAUDE.md section 15). Owner.
- 2026-12-15 Startup check (owner rule, CHANGES.md): on server start every required Environment Variable is checked;
  missing or wrong = the deploy fails and the log names the setting (never its value). Owner.
- 2026-12-15 Login session (owner rule, V5 point 26, CHANGES.md): "Remember me" ticked = 7 days sliding (every time
  the app is used, 7 days again), 7 days unused = logged out; not ticked = logged out when the browser / app closes
  (max 1 day); Super Admin / staff always 30 minutes idle logout (V5-24), Remember me has no effect. The number of days
  is not hard-coded: Super Admin > Master Control > Security > "Login session" (7 / 15 / 30 or any), 2FA confirm +
  change log; the new rule applies from the next login / refresh. Device lock (V5-23) stays as before. Built in
  Phase 1.5: backend setting now, the Super Admin screen after Super Admin login + 2FA (like Captcha). Owner.

- 2026-12-15 Owner rule (UI): input focus style. Focus (tap, click or Tab) highlights the whole rounded outer border of
  the field in brand colour (--brand); no inner square / browser outline on the inner input; keyboard users always see
  it; one place in tokens / components, every input on every panel and the website uses it.

- 2026-12-15 Owner rule: branch of a chat / session is deleted from GitHub when the session ends (after everything
  is merged into main); only the branch of the work in progress exists at a time.
- 2026-12-15 Owner rule: owner progress page OWNER-STATUS.md (root, linked at the top of README.md, simple Hinglish):
  overall % + bar + date, 12 Parts table, now, built (with test links), next 3-5, owner jobs, Testing PDF links;
  updated with PROGRESS.md at every phase end (CLAUDE.md section 17).

- 2026-12-15 Owner rule (V5 point 27): "Login method" Email / Phone / Dono (Super Admin > Settings > Login aur OTP),
  default Email, 2FA confirm + change log; Phone = only +91 phone + SMS OTP (Google and email off); Phone only when an
  SMS provider is set and its Test OTP passes; Super Admin / staff login never blocked by it; registration keeps both
  email and phone.
- 2026-12-15 Owner rule (V5 point 28): Claude Code adds common small necessary UI fixes itself (focus highlight,
  captcha "Check again", loading state, clear errors, way to fix wrong input, right tap size on mobile) with locked
  colours / fonts / layout / components, and lists them under "Chhote sudhar" in the Testing PDF. A new feature, page
  or flow is asked first.
- 2026-12-15 Owner rule (login screen): one card; security check box always visible (Email > box > Remember me) with
  self-reset and "Check again"; Remember me ticks only from the box (44px tap area); autofill keeps field colours.

- 2026-12-16 Owner rule: "Done ki checklist" before every "ho gaya" (CLAUDE.md section 18). Credits: cheap model / low
  effort for easy work. Every Phase in a new chat.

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
  Customer "Broker se becho" and "Mere liye listing daalo" use it and are ticked after it exists. Reason: build order (CLAUDE.md section 6). (Changed 25/12/2026: built in Phase 3.9.)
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
- 2026-12-15 Environments now: development (own computer / CI, Docker PostgreSQL) and staging (Vercel + Render +
  Supabase, free). Live = the own server (Hostinger, Docker) in Part 12, so no separate free "live" copy now.
  Reason: free plans allow it, and live must end on the own server anyway (V4-10).
- 2026-12-15 Staging region: Render Singapore + Supabase Singapore (ap-southeast-1), Vercel functions sin1.
  Reason: Render has no India region; API and database in the same region keep each query fast. Live moves to Mumbai.
- 2026-12-15 Database: Prisma 7.9 (7.10 CLI is published without provenance, blocked by our supply-chain rule) with
  the node-postgres adapter. IDs are UUID v7. Snake_case tables. Phone stored as keyed hash (unique) + encrypted value.
- 2026-12-15 Row-level security (V5-24 second wall): every request runs in a transaction as the NOLOGIN role
  `aangan_app` (no RLS bypass) with the member's id/role in transaction settings; policies allow own rows, Super Admin,
  or an explicit "system" context (login lookup, jobs). Staff get rules panel by panel later. Works with Supabase's
  transaction/session pooler because everything is transaction-local. Limit: it protects against missed checks in our
  code (IDOR), not against arbitrary SQL; SQL injection is blocked separately (Prisma parameters only, lint rule bans
  `$queryRawUnsafe` / `$executeRawUnsafe`).
- 2026-12-15 Append-only and fixed rules in the database itself: consents and audit_logs cannot be updated, deleted or
  truncated (trigger), the account role can never change (trigger). Supabase's public REST API gets no access to any
  table (grants revoked, default privileges revoked).
- 2026-12-15 Database TLS: always verified (public CAs + Supabase root CA, fingerprint checked from Supabase's own
  download); `DATABASE_SSL=off` only allowed in development. Health: `/api/v1/health` (process up) and
  `/api/v1/health/ready` (database reachable, used by the hosting health check).
- 2026-12-15 Migrations run automatically when the API container starts (`prisma migrate deploy`), so the same image
  works on Render and on the own server. Every migration must be backward-compatible (old version keeps working while
  the new one starts, V5-19).
- 2026-12-15 The website forwards `/api/v1/*` to the API (Next.js rewrite; on the own server a reverse proxy does the
  same). Reason: one address for the browser, so login cookies are first-party and no cross-site requests are needed.
- 2026-12-15 Render deploys staging only after all GitHub checks are green (`autoDeployTrigger: checksPass`).
  Replaced 16 Dec by `autoDeployTrigger: commit`, see the deploy-order entries of 16 Dec.
- 2026-12-15 Staging addresses: website https://aangan-snowy.vercel.app (Vercel, region sin1), API
  https://aangan-api-staging.onrender.com (Render free, Singapore), database Supabase (Singapore, session pooler).
  Render free sleeps after 15 minutes idle (first request ~1 minute); fine for testing, live is Hostinger (Part 12).
- 2026-12-15 Claude Code cloud environment "aangan" (personal): allows only the two staging hosts above so Claude can
  check staging after a deploy; setup script runs `pnpm install --frozen-lockfile` in a fresh session.
- 2026-12-15 Design system (Phase 1.3): one tokens file `apps/web/src/design/tokens.css` with the SAME variable names
  as the locked files (`--bg`, `--card`, `--ink`, `--brand` ...), so screens copy locked styles 1:1. The effective
  locked values are used (the locked file overrides its first `--shadow` / `--shadowLg` / glass values at the end).
  Text sizes are in rem (1rem = 16px, same pixels as the locked file), spacing / radius / heights in px. Reason: V4-13.
- 2026-12-15 Styling with CSS Modules (built into Next.js), one small CSS file per component; no CSS framework.
  Reason: exact copy of the locked CSS, nothing extra shipped to the phone (speed), easy to replace (V4-13).
- 2026-12-15 Fonts (Plus Jakarta Sans, Noto Sans Devanagari, Noto Sans Gujarati) self-hosted with next/font: downloaded
  at build time and served from our own site. Reason: faster first load, no request from the user's phone to Google.
- 2026-12-15 Language, theme and text size are kept in 3 cookies (not secret). The server draws the page in the right
  language and theme from the first byte (no flash), so pages render on request. After login they are also saved to
  the profile (Phase 1.9). Unknown cookie values fall back to the defaults (English, Light, Normal).
- 2026-12-15 Language files: `apps/web/src/i18n/en.ts`, `hi.ts`, `gu.ts` (typed; a test checks all 3 have the same keys
  and no empty text). The server sends only the current language's texts. Switching = cookie + the server redraws the
  page. Texts that exist in the locked files are copied word for word. Super Admin text editing (P1 "Languages") later
  moves these texts to the database (Part 10).
- 2026-12-15 Theme: Light (default), Dark, Auto (follows the phone / computer setting). The header button switches
  Light <-> Dark as in the locked UI; Auto is chosen in Settings (1.9). Text size: Normal 100%, Large 112.5%,
  Extra large 125% of the browser size.
- 2026-12-15 Parts not in the locked files, built from the same tokens: loading skeleton; form mistake text colour
  `--errorInk` (locked red #B42318 in light, a lighter red in dark because #B42318 is hard to read on dark);
  Pagination with more than 5 pages shows 1 ... 5 6 7 ... 20 (neighbours hidden on phone so it fits 360px);
  Previous / Next on the first / last page are disabled with the locked disabled look (opacity .35, year picker).
  Table and toast are copied from the approved SuperAdmin-Payment-Settings.html.
- 2026-12-15 Component page `/design` (planned in the Part 1 plan, Phase 1.3) shows every component with sample text,
  in all languages / themes / text sizes, for testing. Not indexed by search engines; switched off on live
  (`APP_ENV=production`, Part 12 checklist; same name the API uses).
- 2026-12-15 Messaging Service (Phase 1.4, V5-20 / V5-25): `apps/api/src/messaging`. Email adapter = SMTP (nodemailer,
  TLS certificate always checked, TLS 1.2+; port 465 = TLS from the start, other ports = STARTTLS required; `SMTP_TLS`
  can set it; `off` only in development). SMS / WhatsApp: only the adapter interface, nothing connected. OTP email
  in the member's language (en / hi / gu). Settings: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM.
- 2026-12-15 Render's FREE plan blocks outgoing SMTP on ports 25, 465 and 587 (Render changelog, Sept 2025). Free
  alternative chosen: the owner's SMTP server also listens on port 2525 (or another open port); paid Render is not
  allowed before Part 12. On the own server (Hostinger) the normal port 465 / 587 can be used again.
  Update (owner rule 15 Dec): staging now uses Brevo's relay on port 2525 instead of the owner's server.
- 2026-12-15 OTP Service (V5-20, V4-10, V5-24): table `otp_challenges` keeps only keyed hashes (HMAC-SHA256 with
  `HASH_SECRET`) of the address (Gmail dots / plus removed) and of the code. 6 digits from the crypto random source,
  5 minutes valid, new code after 30 seconds, max 5 codes per hour, 5 wrong codes = 15 minutes locked; a new code
  replaces the old one; codes for one address run one after another (database advisory lock), so limits cannot be
  raced. A correct code gives a one-time "proof" (10 minutes) that login / registration use next. Purposes: login,
  register, account delete. Extra per-IP limits: send 10 / minute, verify 20 / minute. If the email cannot be sent,
  that code is cancelled at once.
- 2026-12-15 `HASH_SECRET` (min 32 characters) is required outside development; on Render it is made with the
  "Generate" button (render.yaml `generateValue`). Changing it makes all open OTP codes invalid (nothing else yet).
- 2026-12-15 Captcha Service (V5-25): `apps/api/src/captcha`. Adapters: Cloudflare Turnstile and Google reCAPTCHA v2
  ("I'm not a robot", closest to Turnstile). A provider is available only when both its keys are in the Environment
  Variables. Provider choice is stored in `platform_settings` (default Turnstile); only Super Admin may change it
  (database row-level security), only within 5 minutes of a 2FA check, and every change goes to the append-only
  audit log (from, to, reason). Fails closed: provider without keys or not reachable = "service unavailable", never
  "let it through". The website asks `GET /api/v1/captcha/config` which widget to show, so a switch needs no new
  website version. Turnstile widget language "auto" (Gujarati is not sure to be supported); reCAPTCHA gets `hl`.
  The Super Admin screen comes with Super Admin login + 2FA (after Phase 1.10, PROGRESS Part 10 line 25a).
- 2026-12-15 Email provider switch (owner rule 15 Dec): two adapters on the same SMTP code: "brevo" (Brevo's relay
  `smtp-relay.brevo.com`, port 2525 by default, STARTTLS required, certificate checked; env BREVO_SMTP_LOGIN,
  BREVO_SMTP_KEY, BREVO_FROM, optional BREVO_SMTP_PORT 2525 / 587 / 465) and "smtp" (own domain server for live; env
  SMTP_HOST / PORT / USER / PASSWORD / FROM). A provider is in the list only when its keys are in the env. Choice
  stored in `platform_settings` key `login.email_provider`; when nobody chose: own domain first, else Brevo. No "Off"
  option, because members log in with email OTP. If the chosen provider's keys are removed, email goes out through
  the other provider (and a warning is logged) so logins keep working. Captcha and email use one shared helper
  (`apps/api/src/settings/provider-setting.ts`: Super Admin only, 2FA within 5 minutes, audit log), Payment will too.
  The Super Admin screen comes after Phase 1.10 (PROGRESS Part 10 line 25b).
- 2026-12-15 Brevo sender: on staging the "From" address must be a sender verified in Brevo (Brevo sends a 6-digit
  code to it). A free Gmail / Yahoo address as sender lands in spam or is refused (their DMARC rules), so the sender
  should be an address on the owner's domain; authenticating that domain in Brevo (DNS records) is recommended.
- 2026-12-15 Staging 500 fix: on PostgreSQL 16+ a non-superuser that creates a role (Supabase "postgres") is its admin
  but may not SET ROLE into it; the security_rls check ("MEMBER") counted admin membership as enough. Migration
  `20261215120000_app_role_set_option` grants the SET option (INHERIT stays off). The readiness check
  (`/health/ready`) now runs a query as aangan_app instead of a bare "SELECT 1". CI job "Database tests
  (Supabase-like PostgreSQL)" (parallel to the plain one, so CI stays fast): postgres:17, app user `supa_owner`
  (non-superuser, CREATEROLE, BYPASSRLS like Supabase's "postgres"), roles anon / authenticated / service_role;
  migrations as that user, no anon grants, SET ROLE aangan_app works, then all API + database tests. Checked: with
  the SET option removed, 9 of these tests fail, so the 15 Dec bug would have been caught.
- 2026-12-15 Startup check (owner rule 15 Dec), `apps/api/src/main.ts` + `src/startup`: (1) staging / live need
  DATABASE_URL, HASH_SECRET, TURNSTILE_SITE_KEY + TURNSTILE_SECRET_KEY and one full email set (Brevo, or the own
  server's SMTP_*); all missing names in one message. (2) Database reachable and usable as aangan_app. (3) Every key
  that is set is tried: SMTP login without sending (Brevo / own server), captcha secret with a dummy token (the
  provider answers "invalid secret" only for a wrong key). Wrong = the server stops before listening, so Render's
  deploy fails and the old version stays live. Provider not reachable = only a warning (an outage at Brevo or
  Cloudflare must not block a deploy). Error texts carry names only; a broken URL error never shows the URL
  (it can hold the database password). Not checkable at start: the Turnstile site key and the Brevo sender
  verification (they show up on the first real use).
- 2026-12-15 API test files share one database, so they run one after another (`fileParallelism: false`), still
  under 10 seconds.
- 2026-12-15 Phase 1.4 test box "Email OTP test" on the `/design` page (development / staging only), so the owner
  can test real email OTP before the login screen (1.5) exists.
- 2026-12-15 Login (Phase 1.5, V3-2, V4-10): the website asks for a code (POST /otp/email/send, purpose login, behind
  the captcha), then POST /auth/login/email with email + code + Remember me. The server checks the code (all OTP limits
  apply), and only THEN looks for the account, so nobody can test which emails have an account. No account = "Create
  an account first" (registration comes in 1.7). Account CLOSED = no login. Every other state (pending, demo, demo
  expired, suspended, blocked) gets a session; the right state screen comes with the dashboard shell (1.8, Common p3,
  V5-22). Super Admin, staff and members with 2FA switched on get NO session until the 2FA step exists (1.10).
- 2026-12-15 Session (owner rule point 26): random 256-bit token in an httpOnly, SameSite=Lax cookie (Secure and the
  "__Host-" name prefix on staging / live); the database keeps only its keyed hash. "Remember me": cookie and server
  end both slide by the Super Admin number of days (`security.login_session`, default 7, 1 to 365), renewed at most
  once an hour of use; not ticked: cookie without an end date (ends with the browser) and a server end 1 day after
  login, never extended; Super Admin / staff: 30 minutes idle, renewed every minute of use. The days are read at
  every login and every renewal, so a change applies from the next login / refresh. A login on a browser that
  already has a session ends the old one. Logout ends the session on the server and removes the cookie. Every login
  and logout goes to the audit log (no email or other personal data in it). Reason: point 26 + V5-24.
- 2026-12-15 Device id (base for device lock 1.10 and one-demo check 1.7): a random id in its own httpOnly cookie
  (400 days, the browser maximum); the database keeps its keyed hash, "phone" or "computer" (from the browser's own
  mobile hint) and a short label like "Chrome on Android". Device limits themselves come in 1.10 (V5-23).
- 2026-12-15 The SuperAdminSetting helper (`apps/api/src/settings/provider-setting.ts`) now stores any Master Control
  value (not only "which provider"): Super Admin only, 2FA within 5 minutes, change log. Captcha, email and login
  session use it; payment will too.
- 2026-12-15 Audit rows written by a member use createMany (INSERT without RETURNING): row-level security lets a
  member add an audit row but not read it back (only Super Admin reads the audit log).
- 2026-12-15 Login screen (locked): copied 1:1 and checked by rendering the locked file itself next to our screen at
  390 / 360 / 1280 px in en / hi / gu (pixel difference: only 2 anti-aliasing pixels). The locked email box is 50px
  plus its border (the locked file has no box-sizing there), so ours uses the same 52px. Parts not in the locked login:
  (1) after "Send OTP" the locked registration code box appears under the email (label, code + Verify, "We sent a
  6-digit code"), and "Send OTP" becomes "Resend"; (2) mistakes show in the locked consent-error box style;
  (3) the captcha: Turnstile in "interaction-only" mode, so normally nothing is shown and the locked layout stays the
  same; Cloudflare shows its box only when it needs a tap; (4) "Terms & Conditions" / "Privacy Policy" open the locked
  policy dialog with the locked texts (only the page language is sent; [placeholders] are filled in 1.9).
  "Continue with Google" is in place and starts working in 1.6; "Create account" opens /register, built in 1.7.
- 2026-12-15 After login the member lands on /app: a small page from the same tokens (name, how long the login lasts,
  the locked "Log out" button) until the locked dashboard shell arrives in 1.8. It asks "who is logged in" from the
  browser (not from the website server), so a sliding "Remember me" cookie is renewed in the browser too.
- 2026-12-15 E2E login tests read the real email code: Playwright starts a local test mail catcher and the API in E2E
  sends to it; captcha is switched off only in the E2E test database. Nothing in the product is faked.

- 2026-12-15 Input focus style lives in one place: tokens `--fieldFocusLine` (= --brand) and `--fieldFocusRing`
  (1px brand ring, so the line looks 2px thick without moving the layout), and one rule in `design/global.css`:
  `[data-field]:focus-within` paints the border, and the inner input / textarea / select gets `outline: none`. A
  field is marked by `TextField` (already has it), the new `FieldBox` wrapper (for boxes like the locked email box
  with an icon), or `data-field` on a bare input. Reason: CSS `:focus-within` works for mouse, touch and keyboard
  alike, so focus can never vanish, and the locked screens keep their own shapes. The unit test
  `design/field-focus.spec.ts` scans every screen file and fails if an input is built without it, so future
  inputs cannot miss the rule. The global `:focus-visible` outline stays for buttons and links.

- 2026-12-15 Login method (V5-27) is built as a Super Admin setting `login.method` (same helper as Login session:
  2FA within 5 min + change log). "Phone" and "Dono" need SMS login, so both are refused with SMS_NOT_READY while no
  SMS adapter is connected (owner: no SMS provider now); once one is connected its "Test OTP" result will be part of
  this check. If a phone method is stored and the SMS provider later disappears, login falls back to email (logged),
  so nobody is locked out. GET /auth/login-options tells the login screen what to show. In phone mode member email
  login answers LOGIN_METHOD_OFF; Super Admin / staff are checked first and never blocked. The phone field, SMS OTP
  endpoints and the Email / Phone tabs are built together with the SMS provider (they cannot be used before); until
  then the login screen hides Google in phone mode and keeps the email field for Super Admin / staff.
- 2026-12-15 Security check on login: the Captcha component no longer has a "quiet" mode; the box is always shown
  (owner rule). Turnstile `refresh-expired: auto` + reset on expiry; on error / config failure a locked outline Button
  "Check again" re-renders the widget. Every Send OTP try clears the token and renders a fresh check.
- 2026-12-15 Remember me: only the 18px box is the checkbox button (role checkbox, labelled by the text); its button is
  44 x 44 with negative margins so the box stays where the locked design puts it.
- 2026-12-15 Autofill: browsers' own autofill colours cannot be overridden by CSS, so global.css delays their
  background change for ever (transition 600000s) and sets -webkit-text-fill-color to --ink on every [data-field]
  input (:-webkit-autofill and :autofill in separate rules, so an unknown pseudo-class never drops the other).

- 2026-12-16 Deploy order: Render deploys the API only after the GitHub checks pass (~10 min), Vercel built the website
  at once, so for a few minutes the new website called an API that did not have the new route (login-options 404).
  Vercel's "Ignored Build Step" (apps/web/vercel.json) now runs scripts/wait-for-api.mjs for production deploys: it
  waits until /api/v1/health/ready shows this commit, or git shows the commit does not touch the API paths (same list
  as the Render buildFilter), max 20 minutes, then builds. It never skips a deploy. Previews build at once.
- 2026-12-16 Deploy order, fix (owner rule 16 Dec, after a 10+ minute hang on a3ab4f4): Render's `checksPass` also
  waits for Vercel's commit status, which stayed "pending" while Vercel waited for the API: a deadlock until a manual
  deploy. Now Render deploys on every main commit (`autoDeployTrigger: commit`; main only gets pull requests with all
  checks green, and the health check still gates traffic). The script runs in the Vercel build command
  (`node scripts/wait-for-api.mjs && pnpm run build`), not the Ignored Build Step, so it can fail a build: it waits
  only when the commit changes the API paths (diff with its parent: main has one squash commit per pull request; if
  git cannot tell, it waits), max 10 minutes, then exits 1 with what to do (Render Events / Manual Deploy, then
  Vercel Redeploy).
- 2026-12-16 Captcha: the server no longer sends the visitor's IP (remoteip, optional) to Cloudflare / Google. Behind
  Vercel + Render the IP the API sees can differ from the one that solved the box (mobile data, IPv4 / IPv6), and a
  mismatch must never block a real person. The token stays single-use and short-lived. When the provider refuses a
  token, its error codes (never the token) are logged and returned as `reasons` with CAPTCHA_FAILED.
- 2026-12-16 E2E captcha: the test database uses Turnstile with Cloudflare's public testing keys ("always
  passes" pair from developers.cloudflare.com/turnstile/troubleshooting/testing, set in e2e/playwright.config.ts), so the
  real widget, the real token and the real server check run in every E2E; real keys only on staging / live.
  Locally, Node needs NODE_USE_ENV_PROXY=1 behind a proxy; CI has direct internet.
- 2026-12-16 Staging check: `e2e/staging.config.ts` + `e2e/staging/staging.spec.ts` (phone 360 + desktop): health +
  version, favicon, every page's links (no 404), all API answers 2xx (401 on /auth/me when logged out is right),
  console errors only from our origin, login buttons. A robot cannot solve the real captcha, so code login is
  covered by the testing-key E2E. Run after every deploy, before telling the owner.
- 2026-12-16 "Create account" shows "Coming soon" (common.comingSoon, en / hi / gu) until Registration (Phase 1.7)
  instead of a link to a page that does not exist. Favicon: app/favicon.ico + app/icon.svg from the brand mark.
- 2026-12-16 GET /api/v1/auth/session answers 200 always ({ member } or { member: null }), renews a sliding cookie and
  removes a dead one (same code as SessionGuard). Screens that work logged in or out use it, so a logged-out visit has
  no 401 in the browser console (Done checklist point 2). Protected routes (/auth/me etc.) still answer 401.

- 2026-12-16 Login small fixes (owner rule): "Resend" waits for the server's resendAfterSeconds (or retryAfterSeconds of
  OTP_TOO_SOON) with a countdown; an expired code (OTP_EXPIRED) empties the code box. Account existence is told only
  after a correct code (ACCOUNT_NOT_FOUND from POST /auth/login/email; send OTP never looks up accounts, V5-24). Then
  "Create account" next to the message shows "Coming soon"; in Phase 1.7 it opens Registration with the email filled
  and already verified (a server proof valid 15 minutes, made together with Registration so no unused code now).
- 2026-12-16 Staging Send OTP 400: Cloudflare answered invalid-input-secret for real tokens on /login and /design (the
  Render secret existed but did not belong to the served site key). Fixed by the owner on Render; the startup check
  cannot see this (a dummy token gives invalid-input-response for any existing secret).

- 2026-12-16 Monitoring (owner rule): ProviderHealthService checks the active captcha and email provider with the same
  key check as the startup check, once after start and every hour (setInterval in the API process, unref; no extra
  service or cron on the free plan). /health/ready shows the last result but readiness still depends only on the
  database, so a provider outage never blocks a deploy. Fail = error log "SUPER ADMIN ALERT"; Part 10 turns it into a
  real notification. Limit: Cloudflare cannot tell from a dummy token whether a secret belongs to the site key.

- 2026-12-16 Owner rule: no permission / "OK" questions in the middle; each job runs end to end and ends with one
  message (CLAUDE.md section 19). Questions only for a key / account, a decision outside the PDF, or delete / money /
  live data.
- 2026-12-16 Owner rule (Part 12, not now): "Apna SMTP" provider (Gmail App Password or own-domain mail) next to
  Brevo, Super Admin switch with a "Test email bhejo" button; built at the Hostinger launch (Render free blocks SMTP
  ports). The Messaging Service already has the smtp adapter slot, so it is a new switch option, not a new service.

- 26/12/2026 Vercel: no preview build for work branches (`claude/*`, `git.deploymentEnabled` in apps/web/vercel.json). The free plan allows 100 deployments a day; with 38 merges in 24 hours the previews nobody
  opened used up the other half, and the website of Phase 6.2 could not go Live ("Deployment rate limited"). The website is still built in CI for every pull request; only `main` is deployed.
- 28/12/2026 Red marks on `main` (the owner found them on GitHub, his "Ha" to two rules). All 262 commits were looked at: 19 are red. 6 = the daily limit of Vercel, 8 = a test really failed
  after the merge or in the nightly run (all fixed in a later commit, none switched off), 5 = GitHub / build / deploy trouble. An old mark never changes; the fix is in a later commit.
  (1) `apps/web/scripts/skip-docs.mjs` (Vercel "Ignored Build Step"): only documents changed = the website is not put up again. It compares with the LIVE version, not with the commit before:
  the code of #234 came Live only through the documents of #235. Vercel counts a skipped build in its limit of 100 a day too, so this saves build time, not the limit; the limit is safe since the
  previews are off (#226): the busiest 24 hours ever had 52 commits on `main`. (2) `tools/main-is-green.sh` after every merge and at the start of a session (CLAUDE.md section 18 point 6).
- 2026-12-16 Rate limits (owner rule, V5-24): @nestjs/throttler with two named counters, "ip" (every route, per real
  client IP; TRUST_PROXY_HOPS=2 behind Vercel + Render) and "account" (every route, per hash of the session cookie, so
  one account is limited from any IP; skipped when logged out). Login / OTP routes carry @RateLimit(route), which sets
  a stricter "ip" limit from config.rateLimits (env RATE_LIMIT_PER_IP / _PER_ACCOUNT / _LOGIN / _OTP_SEND /
  _OTP_VERIFY, defaults 120 / 240 / 20 / 10 / 20 per minute). 429 body { code: TOO_MANY_REQUESTS, retryAfterSeconds }.
  Alerts: error log "SUPER ADMIN ALERT" once per 15 minutes per IP / session (real notification in Part 10); the
  session is named only by a short hash. Counters are in memory (one API process now); Part 12 adds Redis storage
  (REDIS_URL) so several servers count together. Per-feature download limits (contacts, listings) come with those
  features.

- 2026-12-16 Validation (owner rule, V5-28): one plain-JavaScript workspace package `packages/validation` (no build
  step, ESM + .d.ts) holds every format rule and limit: LIMITS, isEmail / cleanEmail / normalizeEmail, isIndianMobile /
  cleanPhoneInput, isOtp / cleanOtpInput. The web imports it in components (EmailField, PhoneField, login), the API in
  class-validator decorators (apps/api/src/common/validators.ts: Trim, IsAanganEmail, IsOtpCode), so both sides check
  the same thing and the API checks again. Disposable domains: a CC0 list (github.com/disposable-email-domains) in
  apps/api/data/disposable-email-domains.txt, checked on the server only (the list is too big for the page; parent
  domains match too); refresh with `curl -fsSL https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf -o apps/api/data/disposable-email-domains.txt`.
  Hints appear after the person leaves a field (not while typing), Submit stays off until all is right; the old red
  alert box under the login form is only for server answers now.
- 2026-12-16 Rate limits for CGNAT (owner rule): per-IP defaults raised to 3000 / 600 / 300 / 600 per minute (any route
  / login / Send OTP / Verify OTP), per account 240 / min; per-email OTP rules unchanged. The IP counter uses
  CF-Connecting-IP only when TRUST_CF_CONNECTING_IP=true, because any client can send that header when the API is not
  behind Cloudflare. Staging: false (Render's own edge would put the Vercel server's IP there). Hostinger behind the
  Cloudflare proxy: true, with the server firewall allowing only Cloudflare's IP ranges (Part 12).
- 2026-12-16 Deploy wait 30 minutes (owner rule): apps/web/scripts/wait-for-api.mjs WAIT_MS 30 min; Render free builds
  sometimes take about 14 minutes.

- 2026-12-16 Google login (Phase 1.6, V3-2 / V4-10): our own server runs the OpenID Connect "authorization code" flow
  (no Google script in the page, no Supabase Auth, no new library). POST /auth/google/start checks the captcha (login
  needs it, V5-25) and answers with Google's address; the browser opens it; Google comes back to
  GET /api/v1/auth/google/callback on the website's own address (Vercel rewrite, so the session cookie stays first-party),
  which sets the session and sends the browser to /app, or to /login?google=<CODE> with the reason (en / hi / gu).
  Protection: state (login CSRF), nonce, PKCE S256, prompt=select_account (shared phones), a 10-minute httpOnly flow
  cookie `__Host-aangan_gflow` holding a random seed + Remember me + start time; state / nonce / verifier are keyed
  hashes of it, so nothing is stored in the database for an unfinished login. The ID token comes straight from Google's
  token endpoint over TLS, so (OpenID Connect Core 3.1.3.7) the TLS check replaces the signature check; issuer,
  audience, expiry, nonce and email_verified are checked. Account: found by Google's stable id ("sub", stored only as a
  keyed hash in users.google_subject_hash), else by the normalised email (Gmail dots / plus, V5-21); the first Google
  login links the id. An account already linked to another Google account is refused (GOOGLE_ACCOUNT_MISMATCH: email
  code instead). No account = the same "no account" answer as after an email code (Registration with the Google email
  comes in 1.7). Same account rules as email login (closed, phone-only Login method, 2FA for Super Admin / staff).
  Env: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI, required on staging / live (startup check: a
  made-up code makes Google say invalid_client only for wrong keys); also in the hourly provider check (/health/ready
  "google"). Only development may point GOOGLE_AUTH_URL / GOOGLE_TOKEN_URL at a local stand-in: the E2E uses a
  test-only Google account chooser (e2e/fake-google.ts) like the test mail catcher; the product always talks to Google.
- 2026-12-16 Captcha and language / theme (V5-28 small fix, owner 16 Dec): Turnstile / reCAPTCHA cannot change the look
  of a drawn box. Before the check is solved, a switch draws the box again (nothing lost). After it is solved the box
  and its token stay (Cloudflare: a token is valid 5 minutes and used once), so the member never ticks twice; the next
  fresh check (after the token is used or expires) is drawn in the new look. Allowed by Cloudflare's rules: the token is
  not stored or reused, only kept until its one use.

- 2026-12-16 Owner rule (error messages): the disposable-email answer is neutral ("Use another email address."; shortened from "Please use..." in 1.7 so it fits the narrower registration box on a 360px phone), never naming temporary mail (the server code EMAIL_DISPOSABLE is unchanged). Every error line is one line
  on phone and web: texts are kept short (each must fit at normal size with 8% room to spare in a 360px phone box, en / hi / gu; E2E
  "every red-box message fits on one line"), shown with `components/OneLine` (white-space nowrap; if a text is still too
  wide, e.g. large text size, it shrinks in 0.5px steps down to 10px instead of wrapping). The red-box fallback for a 400
  answer is its own short text (otp.checkEmail); the field hint keeps otp.emailInvalid. New error texts must pass the
  same E2E check.

- 2026-12-16 Phase 1.7 (registration), technical decisions:
  - No role is pre-selected on step 1 (the locked file shows Broker picked only as a sample). The role can never change
    later (Common p3), so the member must pick it himself. Continue stays off until a role and both boxes are ticked;
    tapping it anyway says what is missing in one line (V5-28 small fix, "clear errors").
  - detNeed is shortened to "Fill all details, verify email." (en; hi / gu the same) so it stays on one line at 360px
    (owner rule 16 Dec, error lines). All other locked texts are word for word.
  - Demo after registration (V5-22, P1 Demo): stored in the Super Admin setting `demo.config`, default ON with Broker 7,
    Builder 10, Developer 10, Vendor 7 days. Customer has no demo and starts active. Demo OFF = account starts pending
    (Super Admin activates it). The Super Admin screen for it comes in Part 2.
  - One person, one demo (V5-21): an append-only table `demo_grants` keeps keyed hashes of phone, normalised email and
    device for every demo given. If a new registration matches any of them, the account starts pending (no second
    demo) and gets review flags (PHONE_USED_DEMO / EMAIL_USED_DEMO / DEVICE_USED_DEMO) for Super Admin. A device id is
    always set at registration (a new one is made if the browser has none).
  - Phone (V5-20, V5-24 encryption): saved as +91XXXXXXXXXX, a keyed hash for "one number = one account" and the
    number itself encrypted (AES-256-GCM). The key is derived from HASH_SECRET (one key per purpose), so HASH_SECRET
    must never change once there are real accounts; key rotation is planned in Part 12.
  - Consent record (V3-2): two rows (Terms and Privacy) with the policy version (`POLICY_VERSION` in the shared
    validation package) and the time. If the page sent an older version the server answers "Terms changed. Tick again."
    The screen that asks existing members to agree again after a policy change comes with the Terms / Privacy pages in
    1.9 (PROGRESS Part 1 line 18 stays open until then).
  - Email in registration must be proved: either the 6-digit code on step 2 (Send code needs the captcha, V5-25), or a
    login that just proved it (email code or Google) but found no account. Then the server sets a 15-minute encrypted
    httpOnly cookie, and /register opens with that email already verified; with Google it also links the Google
    account. The server checks the proof before it says "email / number already has an account", so nobody can probe
    which numbers are registered.
  - After registration the member is logged in on this browser only (like login without Remember me); the locked
    registration screen has no Remember me box.

- 2026-12-16 Owner rules after testing 1.7 (login + registration):
  - No red console line for a normal answer: "no account" (404), "wrong code" (400) and "wait" (429) are answers, not
    errors. The website sends `X-Aangan-Answer: soft`. The API then sends any 4xx as 200 with the same body plus
    `refused: true`, and the website reads it as the same refusal. Other clients (apps, API docs, tests) keep the normal
    4xx, and 5xx are never changed. Reason: a browser prints every 4xx as a red console line, and the owner's rule is no
    console error from our code.
  - Login: while "No account with this email" and its Create account button show, the card's own "New to Aangan?
    Create account" row hides, so the button appears once.
  - Registration step 1 goes on by itself the moment the role and both boxes are done (after 0.45 s, so the tick is
    seen). Continue still works. After Back, step 1 waits for Continue.
  - Registration step 2 ends by itself when everything is right: at the moment the email gets verified, the number
    gets its 10th digit, or the member leaves the name / city field. Typing alone never sends it (a city "Ah" on the way
    to "Ahmedabad" is valid already), and anything typed after that moment cancels it. The button still works.
  - "Account already exists" is said early, but never before the email is verified (owner asked; Claude decided).
    Right after the email code (or the login ticket), the page asks POST /auth/register/check and shows "Email / Number
    has an account" with a "Go to Log in" button. Not before the code: then anybody could type any number or email and
    learn who is on Aangan (privacy, DPDP 2023, lists of brokers' numbers for spam / scams, V5-24 no account
    enumeration). The check needs a proven email and is rate limited like login.
  - A half-filled login / registration card is cleared after 2 minutes without a tap, key or scroll. The owner asked
    for "kuch second"; 2 minutes, so a member reading the screen is not interrupted. After "Send code" it waits at least
    the code's life (5 minutes), because the member may be in the mail app. Registration goes back to step 1, and the
    email proven at login (15-minute ticket) is forgotten too (POST /auth/register/forget, also on Cancel registration).

- 2026-12-17 Captcha box width and buttons (owner rule 17 Dec, Login fixes): Turnstile is always rendered with
  `size: 'flexible'` (the 360px compact switch is removed). Cloudflare's flexible widget is never narrower than 300px
  (reCAPTCHA 304px), but the card's field is 246px at 320px and 286px at 360px; so when the card is narrower the
  widget keeps its minimum width inside and is scaled down (CSS transform, a ResizeObserver keeps it in step) to the
  exact card width, with the outer height reduced to match. No layout or token changes. Every action that needs the
  captcha (login Send OTP, Continue with Google, registration Send code) is disabled until the captcha gives a token;
  `expired-callback` / `error-callback` clear the token, so the buttons switch off again until the next Success. The
  Google button got a disabled look (opacity 0.6, like the locked disabled buttons). Load failure keeps the one-line
  message + "Check again". Reason: a click before Success always failed on the server anyway (fail-closed captcha),
  so a disabled button is the honest state. Tests: unit (Turnstile mock: off -> on -> off on expiry), E2E width at
  320 / 360 / 375 / 390 / 412px + load-fail, staging width + button state at 320 / 360px. Claude Code.

- 2026-12-17 Phase 1.8 (dashboard shell + account state screens, Common p3-4, V5-22, Client-11):
  - Everything after login lives under `/app` behind one gate (`AppGate`): it asks `/auth/session` from the browser
    (so a Remember me cookie renews) and picks the screen by account state: Active / Demo = the panel; Pending = wait
    screen; Demo ended = plan screen; Suspended / Blocked = "Account is closed"; not logged in = /login. The server
    still checks the session on every request; the gate only chooses what to draw.
  - Panel shell copied from the locked file (isApp): 280px side menu + wide header on a computer; header, 5-tab bottom
    bar (Home, 2 role pages, Add, Menu), Add sheet, drawer and profile menu on a phone; same colours, sizes, radius.
    The Aangan word hides under 380px (locked). Three colours of the locked shell that had no token yet (Add diamond
    gradient, the two dark backdrops) were added to tokens.css.
  - The locked file only has the Broker menu (Home, Customers, Listings, Settings) and a Broker / Customer demo screen.
    Menus of the other roles are my choice, in the same pattern (Home, 2 role pages, Settings), from the PDF panel
    names: Customer = Enquiries + Listings; Builder / Developer = Projects + Enquiries; Vendor = Services + Enquiries;
    Super Admin = Members + Approvals; Staff = Tickets + Members. Add sheet items per role likewise. Every page except
    Home shows "Coming soon" until its part is built (never a 404); a page not in the role's menu goes Home.
  - The locked dashboard home (earnings chart, leads) is Broker sample data, so it is NOT copied: no fake data
    (CLAUDE.md section 11). Home shows a clear "Your dashboard is ready" box until the real screens of Parts 2-10 land.
  - Demo (V5-22): the API sends `demo: { daysLeft, totalDays }` (days counted up; total from account creation to the
    demo end). A DEMO account whose end has passed is DEMO_EXPIRED at once (no waiting for a job), login allowed.
    "Free trial: N days left" shows in the side card, header chip (computer) and a banner (phone), all linking to the
    plan screen. Plans + payment come with Part 11: the plan screen now says so and has Help / Contact.
  - Pending / Demo ended / Blocked use the login screen's header and card (not in the locked files, same tokens).
    Call + WhatsApp buttons read Aangan's support number from `GET /api/v1/support/contact` (public). The number is
    the Environment Variables `SUPPORT_PHONE` / `SUPPORT_WHATSAPP` (+91 and 10 digits, optional; WhatsApp defaults to
    the phone); Super Admin's Support settings (Part 10, PDF "Support ka phone aur WhatsApp number") replaces this
    later. Without a number the screen shows one line "Support number will be added soon." and no dead buttons.
    The owner gives the number (business info), it goes only to the Render Environment Variables.
  - Not built here (later phases, by PROGRESS): Settings page (1.9), notifications bell (Part 10: tap shows Coming
    soon, no red dot), Add sheet actions (each item's own part), reminder 2 / 1 day before demo end (Part 10).
  - The old `/app` test page (`MemberHome`) and its 5 sentences about the login length are removed; E2E tests now log
    out through Profile > Log out (works on phone and computer).

- 2026-12-17 Phase 1.9 (Settings + Terms / Privacy):
  - Settings = `/app/settings` (the locked Settings screen: Theme, Language, Log out, Delete account block + dialog, texts
    word for word). Added with the same card / row / button look (V5-28 small fixes, no new feature): "Auto" theme and
    "Text size" (both are in PDF Common p4: "Light / Dark ... saath me Auto option", "font size badhane ka option"; the
    preference code already supported them), profile edit (name + city; PDF Common p3 "Profile edit"; email and phone are
    shown, phone only as +91 98xxxx3210), "Your devices" list + "Log out from all devices" and "Request my data" (PDF
    Common p3). Email / phone change and verify of a new number stay for later (phone OTP is not connected).
  - API `/api/v1/account/*` (own module, every route behind the session check; database row-level security on):
    profile (GET / POST), devices (GET), logout-all, data-request, consent (GET / POST), delete. New table
    `account_requests` (kind DATA_EXPORT / ACCOUNT_DELETE, status OPEN / DONE): a member sees and adds only their own
    rows; only Super Admin (or the system) closes them. Super Admin's screen to handle them comes with Part 10.
  - Delete account (Common p3): phone + email + 6-digit email code (OTP purpose ACCOUNT_DELETE; Send code needs the
    security check like every code). One answer for any mismatch ("Phone or email does not match"). Then the account
    turns CLOSED at once (login refused), all logins end, an open ACCOUNT_DELETE request goes to Super Admin, audit row
    written. Super Admin and staff cannot delete themselves here. Data is not deleted by the server: Aangan's team does
    it after the request (as the locked text says), so a wrong request can still be looked at.
  - Agree again (V3-2): `GET /account/consent` says whether the member agreed to the live `POLICY_VERSION`. If not, the
    panel shows "Our terms have changed" with two boxes (never pre-ticked) before anything else; the old consent rows
    stay (append-only), two new rows are added. Closed / blocked accounts do not see it.
  - `/terms` and `/privacy`: public pages with the locked policy texts in the page language. The [placeholders] are
    filled from `apps/web/src/i18n/legal.ts`: only [CITY] = Junagadh is known; company name, address, website link,
    grievance officer (name / email / phone) and refund link stay as [PLACEHOLDER] until the owner gives them (business
    info, asked in the owner message). Nothing is invented.
  - Reason for the Testing / E2E helper change: `seedMember` and the login test now also write the two consent rows
    (every real member has them after registration).
  - Plain-PostgreSQL tests run locally; the Supabase-like run (CLAUDE.md section 15.2) could not be reproduced locally
    (the local PostgreSQL 16 refuses `GRANT aangan_app` in the old 1.2 migration for a non-superuser owner; CI uses
    PostgreSQL 17 where it works). The new migration uses the same patterns as `demo_grants`; CI runs it on both.

- 2026-12-17 Owner rule: live sync + scale + advance security (CHANGES.md "Owner rule", CLAUDE.md section 20):
  - Rules and structure only; each panel's events are built in that panel's Part. PROGRESS Part 1 lines 31-33 added.
  - Live sync way (my technical choice): Server-Sent Events (one-way, works through Vercel / Hostinger proxies and on
    Android PWA, needs no extra browser library) with Redis pub/sub between server copies, built with the background
    queue (V5-10/11) when the first panel needs a "within seconds" event. Reason: all events go server -> screen; the
    screen's actions are normal API calls; WebSocket is not needed. Until then: 30 s + focus check (built, 17 Dec, after
    the owner found a device staying logged in after "log out from all devices").
  - Security audit 1 (17 Dec) result is in `testing/Testing-Guide-2026-12-17-security-audit-1.pdf`. Small fixes made:
    deny-by-default route test (a new open API fails CI), catch-all error filter with error ID (no stack / SQL / path).
    Big items are listed to the owner, not changed.

## 2026-12-17 Scale rules (owner rule, CLAUDE.md section 21, docs/SCALE-PLAN.md)
- Rules and the plan are written now; code for them is added Part by Part. Part 1 gets only what fits: timeouts + retry on
  outside calls (email, captcha, Google), idempotency on write APIs, CI speed budget (all in Phase 1.12).
- Why not Redis / PgBouncer / worker code now: one server and no queue job exists yet; adding them early is unused code
  (knip) and cost. The code stays stateless (sessions in DB), so adding them later needs no rewrite.
- Known gap: rate limit counters are in API memory (rate-limit.ts), fine for one server; moves to Redis in Part 12.
- Cost numbers in SCALE-PLAN are estimates, to be re-checked at Part 12.

## 2026-12-17 Merge only by script (owner rule)
- `tools/merge-when-green.sh <PR>` merges only when all checks (incl. Semgrep, gitleaks) are complete and green on 3 polls in
  a row, and the merge is tied to that commit sha. Reason: PR #50 was merged by hand while Semgrep was still running.

## 2026-12-17 Phase 1.10: device lock, authenticator 2FA, first Super Admin
- Authenticator code (TOTP, RFC 6238, SHA-1, 6 digits, 30 s, +-1 step) written with Node crypto (`auth/totp.ts`, checked
  against the RFC test vectors): no extra login library. Only the QR image uses a small package (`qrcode`, SVG made by
  the API). Reason: fewer dependencies in the login path.
- The secret is stored AES-GCM encrypted (`two_factor_secret_encrypted`). A code works once (`two_factor_last_step`, claimed
  with a guarded update, so two requests with one code cannot both pass); 5 wrong codes in a row lock the step 15 minutes
  (also for the right code). The failure count is saved before the error is thrown (an error inside the transaction
  would undo it: found by a test).
- A login that needs 2FA is half done: the API puts an encrypted 10-minute ticket in an httpOnly cookie (`aangan_2fa`:
  who, how, device, "verify" or "setup" + the new secret). No session until the code is right. Google login and
  registration use the same ticket (redirect to /login?step=2fa). A "setup" ticket never overwrites an authenticator that
  exists by now.
- Who needs 2FA: Super Admin + staff always; a member when he turned it on in Settings, or Super Admin switched his role on
  (`platform_settings` key `security.two_factor_roles`; read now, written by the Master Control screen in Part 10 line 21).
  A forced role cannot switch it off. Settings > Two-step login: turn on (QR + first code) / off (a code).
- `sessions.two_factor_verified_at` is set at a 2FA login (the "fresh 2FA" for Master Control changes, Part 10).
- Device lock (V5-23): business roles + Super Admin + staff 1 phone + 1 computer, customer 2 devices. A new login logs out
  the device(s) over the limit (longest unused first), reason `new_device`, and the member's email gets a notice in en +
  hi + gu in one mail (his language is not stored) with an "Aap nahi the?" button. A failing email never stops the login.
  The numbers are defaults in `device-lock.ts`; Super Admin's role-wise limit setting is Part 10 line 21.
- "Aap nahi the?" link = encrypted 7-day token -> web page /lock with a button (a mail scanner opening the link cannot
  lock the account) -> POST /auth/lock: status SUSPENDED, flag LOCKED_BY_MEMBER, all sessions ended, audit entry
  `security.account_locked` with alert super_admin. Unlocking = Super Admin (Part 2). The notification list for Super Admin
  comes with Part 10; until then the alert is the audit entry + review flag.
- First Super Admin: made once at start from `SUPER_ADMIN_EMAIL` (not a secret; Render env var) when no Super Admin exists;
  never a second one silently; no password, he logs in with the email code and makes his authenticator on the first login.
- Live sync (CLAUDE.md section 20): the device that was logged out finds out on its next 30 s check / when the tab is looked
  at again (existing AppGate pattern); real push with Part 12.

## 2026-12-17 Start check tries the database 4 times
- The first 1.10 deploy stopped at the start check (DATABASE_URL check failed once, ~20 s after the migration; the old
  version stayed live). The check now tries 4 times, 5 s apart, and logs each failed try's reason (error name, code, first
  line; never address, user or password). /health/ready still tries once (it must answer fast). After this the deploy went
  Live (2fe14ad).

## 2026-12-17 GitHub Actions minutes (free plan) used up
- 17 Dec: GitHub stopped starting jobs ("recent account payments have failed or your spending limit needs to be
  increased"): the private repo's free monthly Actions minutes are used up. No paid plan (CLAUDE.md section 14), so:
  every PR commit ran each workflow TWICE (push on claude/** + pull_request). Now push runs only on main; PRs run once;
  Security also cancels an older run of the same PR. Roughly half the minutes. Merges still only by
  tools/merge-when-green.sh: while GitHub runs nothing, nothing is merged (PR #54, docs only, waits).

## 28/12/2026 Test site moves to Hostinger now (Phase 12.1a), before Phase 7.10
What happened: Vercel paused the whole team on 28/12/2026 ("Edge Requests", 1.4M of 1M a month on the free plan) until 27/01/2027: the website answers 402. The API (Render) and the
database (Supabase) work. Most likely cause (not measured): the staging tests of Claude Code on the real address, 340+ after every phase.
The owner's words, 28/12/2026: he bought Hostinger KVM 2 on 27/12/2026, for one month (it ends 27/01/2027, renewal Rs 2,099). Ubuntu is on it. ANOTHER product of his already runs there, without
Docker. Aangan goes there now, only for testing, not for customers yet. He does not want to use a domain: people use Aangan as an app. This wins over CLAUDE.md section 14.1 (no paid plan
before Part 12) for this server only. The address of the server stands in his message, never in this public repository.
How (technical, decided by Claude Code; check each point again when starting):
1. Look first, read only: Ubuntu version, memory, disk, open ports, the web server and address of his other product. That product is never stopped, changed or restarted; the system is never
   installed again. Before the first change: a snapshot in hPanel. If something of ours would touch it (same port, its web server), choose another way or ask him.
2. This cloud session cannot log in to the server (only HTTPS goes out). So: ONE script in this repository that he starts once in the Browser terminal of hPanel. After that the server
   fetches each new version by itself (images built by GitHub Actions, public registry), with health check and one-step way back. No key of the server in GitHub.
3. Address without a domain: the free host name of the server, with HTTPS (needed for installing the app, login and Google). To be proved first: that a free certificate is given for
   it, and which port is free next to the other product. People do not see it inside the installed app.
4. Database and files stay on Supabase at first: nothing is moved, nothing is lost when the plan of one month ends. The server is in Mumbai (check), Supabase in Singapore: measure the speed. Too slow = the
   database on the server, with an encrypted backup every day at another place, before anybody uses it.
5. Keys: he copies them from Render to the server himself, into a file only the system can read (the script asks for them). Never in chat, code or git. HASH_SECRET must be the SAME as on Render,
   or codes, logins and hidden numbers do not fit any more. Look for every other key that already encrypts or hashes data.
6. New address also in: Google login (redirect address), Cloudflare Turnstile (host names), emails with links, `API_ORIGIN`, TRUST_PROXY_HOPS, the staging tests, `wait-for-api`, CLAUDE.md section 18.
7. Whoever has the app installed from the old address installs it once from the new one (an installed app belongs to its address). Tell the owner before the switch.
8. Vercel and Render stay as they are until he said OK to the new one; nothing there is deleted. His project "orderx" is in the same Vercel team and is paused too.
9. `tools/main-is-green.sh` said "green" while the website was down: it must also open the website and the API. The new server gets a check of its own that tells when the site is down.
10. Real customers later = Part 12, not now: own server only for Aangan or room proved by a load test, daily backup elsewhere + restore test, firewall, SSH by key only, virus scanner, ZAP scan, fresh database, renewal
   paid for longer. An own domain is advised for that day: the host name belongs to this one server, so another server = everybody installs again; emails (no-reply@...) need one too. His decision then.

### 28/12/2026 Phase 12.1a, step 1: what is known, what is ready
- Owner, 28/12/2026: until the move, a merge may go on when ONLY Vercel is red. Done narrowly: `merge-when-green.sh` and `main-is-green.sh` skip only the
  mark of "Vercel" with the text "Account is blocked."; every other red mark stops as before. Taken out again after the move.
- Seen from outside (nothing changed there): Ubuntu 24.04 (nginx 1.24.0). Ports 80 and 443 belong to nginx of his other product, with its own free certificate.
- A free certificate for the server's own name is possible: the host names of Hostinger stand on the Public Suffix List, so the weekly limit counts for each server alone.
- Address without a port number: only one program can have 443, so nginx has to pass our name on to Aangan: one NEW file of ours and a "reload" (nginx reads its files again, no
  stop, open visits go on), after `nginx -t` said yes. No line of the other product is changed. Asked him first, because he said "do not change". Without his yes: another port (`:8443`), but
  the free certificate also needs port 80 or 443, so that way needs a free name elsewhere (DNS check).
- `tools/server/look.sh`: only looks (memory, ports, nginx names, firewall, speed to Mumbai / Singapore); he sends its page in the chat. The next script is written after that.
- `.github/workflows/images.yml`: every code change on `main` makes two images (website, API) in GitHub's public registry, by plain docker commands; the name `main` moves only when both
  are there. No secret is in an image.
- Found by running both images here: the website image had no icons and no offline page, and its server did not know the address of the API (public pages would be empty). Both repaired.
- Memory of all three together at rest: about 300 MB.
- Installing Docker with apt can restart other programs on Ubuntu 24.04 (`needrestart`): the next script must switch that off and must refuse when apt wants to upgrade or remove anything.

### 28/12/2026 STRICT (owner): the other product on the server is never touched
- His words, 28/12/2026: the other product belongs to him and a friend, it has real customers; nothing of it may be changed, not by him and not by Claude Code, strictly. No domain. He uses Aangan as the
  installed app on the phone, on a computer by its address.
- An hour before he had said yes to one own file in that product's nginx + reload. This stricter word wins: nginx, its files, its certificates (certbot) and ports 80 / 443 are NOT used at all, not even
  a reload. The draft `tools/server/aangan.sh` still has that part and refuses to run until it is taken out.
- New way (technical, Claude Code): Aangan in Docker with its own door on its own port (8443 when free), its own certificate. An app can be installed only over HTTPS, and a certificate for the server's own name needs
  port 80 / 443; so a free name (DuckDNS, no cost, not an own domain) proved by DNS. The address then looks like https://<name>.duckdns.org:8443. Second choice: Tailscale Funnel (no open port, but slower).
- Limits so the other product always has room: memory and processor of Aangan are capped; installing Docker must not upgrade, remove or restart anything (checked before), else stop and ask.

### 28/12/2026 Everything on the Hostinger server, easy to move later (owner)
- His words, 28/12/2026: website, API, database, files, all of it on this server; Vercel, Render and Supabase go. The place is his friend's plan, for one month, only for testing. After it he takes his own
  server; Aangan must go there easily, without doing everything again, and the friend's product must not suffer. This wins over points 4, 5 and 8 of "Test site moves to Hostinger now".
- What stays outside, because it cannot live on a server: Google login, Cloudflare Turnstile, Brevo (email), GitHub (code and ready images), Sentry.
- How (technical, Claude Code): five boxes in Docker, all with the prefix `aangan-`: door (HTTPS), website, API, PostgreSQL 17, S3 storage. Only the door has a port to the outside. Data in Aangan's own folder.
  To do in the code: `config.ts` refuses a database without TLS and storage without https outside development; allow both only for a name inside the private Docker network. Storage program: choose and test one that speaks S3
  and is still maintained. HASH_SECRET, database password and storage keys are made on the server when it starts empty.
- Vercel, Render and Supabase are switched off only after he said OK to the new site; deleting them is asked again then.
- His answer the same day: the database starts EMPTY. On this server NO backup and NO limits for Aangan (memory, processor): it is only a test for one month, nothing is lost when the data goes. On his own server
  later the database starts empty again; from that day it is real, and there backups and all of Part 12 are needed. So no "pack and carry" is built: the same install script runs on the new server.

### 28/12/2026 The install script `tools/server/aangan.sh` (technical, tested here on an Ubuntu 24.04 with a stand-in for the other product)
- Door = Caddy with the DuckDNS part (own image `aangan-door`): certificate proved by DNS, so ports 80 / 443 are never needed; it renews by itself. Address https://<name>.duckdns.org:8443.
- Files = `versitygw` 1.12 (speaks S3, plain files on the disk, maintained). Database = the same PostgreSQL 17 as in CI. Both have no port to the outside. `config.ts`: without TLS only under a plain name inside Docker.
- HASH_SECRET, database password and storage keys are made on the server; he types 10 things (free name + token, 7 keys from Render, his email). A wrong Google key is found by our own start check.
- The other product: the script only asks its start page before and after (Docker, and at the end). Different answer = Aangan's door is shut and it stops. If installing Docker would upgrade or remove anything, it is not installed.
- New version: started beside the old one, looked at, then the door switches: 220 requests during a change, all 200. A version that does not start is left out; `aangan rollback` goes back one.
- Tested: empty install, wrong name / token / key, new version, broken version, rollback, photo storage through our own code (also parts of a video), live line, 7 pages in a real browser, remove. NOT tested here, only on
  the real server: the real certificate, the time from Mumbai, Docker's install by apt (Docker was already here).
- The script does not renew itself, on purpose: whoever may write to the repository must not become root on a server with another product.

### 28/12/2026 Aangan is Live on the Hostinger server; Vercel, Render and Supabase are out (owner)
- He put it there himself with `aangan.sh`, uses the Super Admin panel on it and said OK, 28/12/2026: only Hostinger from now on, every check on GitHub green. The code, files and checks of the
  three are taken out (`render.yaml`, `vercel.json`, wait-for-api, skip-docs, Supabase certificate, the "Account is blocked." exception). Switching off / deleting there he does himself, step by
  step; his project "orderx" in the same Vercel account is not touched.
- Address: https://aangans.duckdns.org:8443. Without `:8443` the other product answers (its nginx takes every name); that cannot be changed without touching it.
- Proved on the real server: certificate, a new version by itself (e585b3f -> 2adbdd7, within 2 minutes of the image being ready), 351 staging tests, other product unchanged before and after.
- GitHub's "Website" check (`website.yml`): after every version all pages, every 3 hours one look. About 1 in 16 GitHub computers gets through to the server on NO port (also not 443): the way between two
  networks, not Aangan. So three look and one is enough; a part that landed on such a computer runs again on another. If a member ever says "does not open": try another network first.
- A cloud session of Claude Code can only open port 443, so it cannot open the address itself; it reads the result of "Website".
- `aangan extra` on the server: support number, Sentry address, translation key (optional; they were on Render). The website's own Sentry address is the repository variable `NEXT_PUBLIC_SENTRY_DSN`.
- Vercel's red mark came from its GitHub app; the owner took `aangan` out of it on GitHub (Settings > Installations > Vercel > Repository access), 28/12/2026. The app itself stays for "orderx".
- Done by the owner, 28/12/2026: support number and Sentry address put on the server with `aangan extra` (its first real run, worked); Render service suspended (answers 503), Supabase project paused.
  No translation key was ever set on Render, so automatic translation stays off until he makes one. Deleting both only later, after asking him.
- API docs page `/api/v1/docs` (owner rule, 28/12/2026): stays ON on the test server, LOCKED at launch: `API_DOCS=false` in `tools/server/aangan.sh` for the launch server (the script writes `true` now), and a check on
  the live site that the page answers 404. The launch is not done without it (PROGRESS.md Part 12 line 7).
- Speed test (28/12/2026): the property page was twice over the line of 200 ms (299, 203) while other tests ran beside it on the same GitHub computer; alone it measures 101-129 ms. It is now measured
  alone (own Playwright project `speed`, after the others). The limits are the same; the numbers of every run stand in the log.
- The CI job on a "Supabase-like" database stays: it is the only test where the app is not the superuser of its database, as on any managed PostgreSQL later.

## 28/12/2026 Phase 7.11: his 6 changes, right after Phase 7.10 in the same chat (owner: "OK all done")
He saw this list with today's state and the advice, and said yes to all of it. Order: first 7.10 complete (merged, checked), then 7.11, then ONE message to him. For every role and the website, phone and computer,
where nothing else is said. They win over the older lines (24-hour time, short side menu, 44px arrow, Super Admin's menu "as he approved it").
1. Time: 12 hours with AM / PM everywhere, "6:03 PM", "11:00 AM" (no zero in front; AM / PM in Latin letters in en / hi / gu); also the hours to choose for a visit, tables, PDFs, exports, emails. Never 24 hours. All of it from
   `apps/web/src/lib/date.ts` (`timeText`, and `indiaTime().time`, which is shown as it is in several places); a test refuses another way. Midnight = 12:00 AM, noon = 12:00 PM. Dates stay DD/MM/YYYY.
2. Bottom bar on a phone: gone while the phone's keyboard is open, back when it closes. Today only a rule for very low screens (`Shell.module.css`, max-height 440px) does it, which a tall phone does not meet. Not for a
   field that opens no keyboard (tick, date buttons). What sticks above the bar (toast, a save bar) must not leave a hole. A test for it.
3. Ad banner on the public Home, ABOVE the search box: the `adSlides` part of `design-reference/Website-LOCKED.dc.html`, exactly (computer `webonly`, phone `mobonly`): changes every 5 seconds, bars to choose, swipe. The ads
   in the design are samples, never shown as real. Super Admin gets a page "Banner": photo, title, line, link of the button, on / off, order (change log; same-origin or https links only). Nothing put in = only the slide
   "Advertise your property here" of the design, its button to Contact. Taking money for it: Part 11; events: Part 10. The speed limits of the Home stay (`e2e/tests/speed.spec.ts`).
4. Side menu (computer) and the menu that opens from the bottom bar (phone): every page of the role that is built, in the order below; only what this member may open (a Sales person of a builder does not see Plan). The 5 icons of the
   bottom bar stay. Long menus scroll inside; Log out and "Back to Aangan website" always reachable. A page that a later Part builds goes into the menu by itself or a test fails.
   - Customer: Home, Search, Saved, My property, Enquiries, What I need, Agreements, Papers, Loan, Settings
   - Broker: Home, Customers, Listings, Enquiries, Deals, Diary, Friends, Agreements, Reports, Profile, Plan, Settings
   - Builder: Home, Projects, Enquiries, Visits, Brokers, Agreements, Company, Team, Reports, Plan, Settings
   - Developer: Home, Projects, Land, Property for sale, Enquiries, Investors, Agreements, Company, Reports, Plan, Settings (and what 7.10 adds)
   - Super Admin: Home, Approvals, Members, Listings, Projects, Agreements, Banner, Switch panel, Settings
   - Vendor, Staff: with their panels (Part 8, 9).
5. Back arrow beside the title (`BackArrow`, now 44px): 36px to see, phone and computer; the area to tap stays 44px. Only this button.
6. Big icons on the Home of the customer (`heroMark`: house, tag, key): phone 68 -> 48px, computer 84 -> 56px, the picture inside in the same measure. Look at all panels on a computer too; an icon that is as much too big is made
   smaller the same way and named in the Testing PDF.
7. The small cards on that Home: "My rent property up" on one line (shorter words), all four cards equally high, en / hi / gu at 360px.

Built 28/12/2026. Decided while building:
- Banner: "Advertise your property here" is always the last slide, also when there are ads, so the place sells itself; alone it has no bars and no count. The rows of the locked design (whose ad, name of the advertiser, place,
  price) are fields of the form too; he may leave them empty and then the row is not there. Only Aangan's own slide has the tick: it is not checked who the advertiser is.
- The word on the button comes from the link (project, property, listings, profile, else "See more"). A link to a page of our website that is not there is refused at once. Another website opens in a new tab.
- What he writes stands there in every language as he wrote it. At most 8 ads. Removing has Undo (10 minutes). No authenticator code: nothing of a member is touched; the change log has every step.
- Speed: only the photo of the first slide is loaded with the page, the others 2.5 seconds later; two sizes (phone, computer). It does not move by itself for somebody whose phone asks for less movement.
- Side menu: `lib/panel-menu.ts` is the one list. `panel-menu.spec.ts` fails when a page is built that is neither in the menu nor in the list of pages that belong to another one, with the reason.
- Keyboard: the bar goes only when a field for typing has the focus AND the screen got lower (`lib/keyboard.ts`), so a tick, a date button or turning the phone changes nothing.
- Big icons: all panels looked at on a computer. Only the customer's Home had icons of that size; the other panels stay as they are.

## 2026-12-17 Repo public: free GitHub security on
- Owner made the repo public (17 Dec): Actions minutes are now unlimited, and GitHub's own secret scanning, push
  protection and CodeQL are free. Before that, a full check (gitleaks over all 141 commits incl. PR refs, every PDF's
  text, emails / phones / service values) found nothing secret.
- CodeQL runs as a job in security.yml (javascript-typescript + actions, no build, pinned action, same concurrency
  cancel), not GitHub's "Default setup": the two cannot run together, and the file keeps it versioned and on the
  merge script's list. gitleaks + Semgrep stay (they also gate the merge).
- Secret scanning + push protection and branch protection are repository settings the session cannot write (the
  GitHub proxy refuses settings writes): the owner turns them on by hand (steps in OWNER-STATUS).
- CI stays light: one phase = one branch = one PR; push runs only on main; every workflow cancels an older run of the
  same PR (concurrency).
- Branch protection needs checks that report on EVERY PR, but CI used to skip docs-only PRs entirely (paths-ignore), which
  would leave a required check missing forever. Now CI always starts on a PR; a "Code changed?" job lets a docs-only PR
  skip every job in seconds, and one gate job "CI passed" (green when all jobs passed or were skipped) is the single CI
  check to require. Required: CI passed, Secret scan (gitleaks), Code scan (Semgrep), Known vulnerable packages, CodeQL.

## 2026-12-17 Owner rules after his 1.10 test (win over V5-20)
- OTP had: email 10 codes / hour, SMS 5 / hour per address and purpose. Only codes never typed in correctly count
  (verified_at empty); a correct code proves the inbox is his, so normal members never meet the limit, while a spammer
  who only sends is still stopped. 30 s gap, 5 min expiry and 5 wrong = 15 min stop unchanged. Rules in
  `apps/api/src/otp/otp.rules.ts` (perHour per channel); SMS uses its number when the SMS adapter is connected.
- Two-step check card: Back (browser, Android gesture) and Cancel open a yes / no dialog ("Stop logging in?"), the safe
  answer "No, stay" is the main button and has the focus, Escape = stay. Built as one `ConfirmDialog` component
  (locked dialog look: backdrop, card, radius 24, glass line, Button primary + outline) so later screens reuse it. Back is
  caught with one extra history entry while the card shows (works the same in the Android PWA). No "leave page" browser
  prompt on reload / close: its text cannot be ours.
- Lock link in the new-device email: the website address comes from CORS_ORIGINS, else from GOOGLE_REDIRECT_URI's
  origin (required on staging / live), so no new setting is needed.

## Phase 1.11 PWA (17 Dec 2026)
- Version of a build: `APP_BUILD` = YYYYMMDDHHmm (UTC, so newer = bigger number) and `APP_VERSION` = short commit id, set once
  by `apps/web/scripts/build.mjs` and written into the code at build time (`generateBuildId` = the version). Plain run of
  `next build` still works (dev version never refreshes itself). Reason: one number for "too old" checks, one name for people.
- Service worker is served by a route (`/sw.js`) so its text carries the version; `no-store`, so a phone sees a new worker at
  once. It keeps ONLY hashed `/_next/static` files, `/icons`, and `/offline.html` (cache name has the version; a new version
  deletes the old caches). Pages and API answers are never kept (private data, always fresh from the server: V5-19).
- Offline page is a plain `public/offline.html` with its own 3-language texts (cookie `aangan_lang`) and the locked tokens:
  it must work with no JS bundle, so it cannot use the site's language files. Same card look as EmptyState.
- Auto-update: `AppUpdater` compares with `/app-version` (live web) and `/api/v1/app/version-policy` on open, on focus and every
  5 minutes. Newer live version: reload now if nobody is typing, else toast "New update ready" and reload when the screen
  changes. At most one automatic reload a minute (no loop). Too old / switched off: refresh at once, caches cleared.
- Min-version switch now = env `APP_MIN_BUILD` and `APP_BLOCKED_VERSIONS` on Render (checked at start; wrong value stops the
  start). The Super Admin screen (2FA confirm + change log) came in Phase 10.14: Emergency switches > "Old versions off"; the env values stay for the start.
- Error / 404: `SystemScreen` (locked EmptyState card + header), shows the error digest as "Error ID" (CLAUDE.md section 20.2).
  `global-error` is the last safety net with its own minimal styles.
- start_url `/app`, theme colour = brand. Icons made from the locked `icon.svg` (192, 512, maskable 512).

## Phase 1.11b owner answers (17 Dec 2026)
- Own "Install app" button: APPROVED by the owner. Built as a card in Settings ("Install Aangan app" + one big button), shown
  only while the browser offers the install (`beforeinstallprompt`) and hidden once installed; iPhone Safari has no such
  offer, so no button there. The offer is captured app-wide (`lib/install.ts`) because the browser fires it early.
- Authenticator step of login: the "Back to website" link is removed on that screen (owner). The normal login card keeps it.
- Authenticator step: 10 minutes after the card opens (same as the server's half-done-login time) it goes back to the login
  card by itself, forgets the half-done login (`/auth/2fa/cancel`) and shows "Time is over. Please log in again." (3 languages).
  Also checked when the phone comes back to the front (a sleeping phone may run the timer late).

## Phase 1.11c owner rules (18 Dec 2026)
- Every kind of email has its OWN template (owner rule): login = teal band + "Aangan login code", registration = green +
  "Aangan new account code", delete account = red band + red warning "do NOT use this code if you did not ask" + subject
  "ACCOUNT DELETE code", new device = orange. Texts in en / hi / gu. A new email later gets its own template, never the
  common one (`apps/api/src/messaging/templates.ts`). The English text keeps "code is: NNNNNN" (test mail reader).
- Code in the email: alone in a big dashed box, `user-select: all`, with the line "Double tap the code to select it, then tap
  Copy". A copy button / link to a page is NOT possible or wanted (Gmail runs no scripts; owner refused the page idea). The
  "Paste code" button was dropped by the owner (the phone keyboard already offers the copied code).
- Phone Home (locked UI, missed in 1.8): the glass greeting card (initials, "Good morning", name, role chip) replaces the
  plain title + line on phone Home for every role. Other phone screens keep their title. Desktop is unchanged.
- Install strip on the public pages: owner OK. Only when the browser offers the install, never in the panel, 15 s after the
  first visit (3 s later visits), "Later" hides 7 days. Installed app (standalone) never shows any install button.
- Super Admin "add another Super Admin" screen: Part 2 (needs 2FA confirm + change log). `SUPER_ADMIN_EMAIL` only makes the
  first one.

## Install strip timing (owner, 18 Dec 2026)
- "Later" hides the install strip for exactly 4 minutes (fixed, not a setting), then it comes back by itself while the
  visitor is on the site; repeats until installed. Replaces the 7 days. No always-visible install icon in the header (owner:
  does not look good).
- The footer link "Install Aangan app" is already in the locked website (`Website-LOCKED.dc.html`, text `installApp`). It is
  built with the public website in Part 4 and uses `installApp()` from `lib/install.ts`; the link is shown only while the
  browser offers the install.

## Email and phone change (owner, 18 Dec 2026)
- Email change: APPROVED, build next (Phase 1.11e). It is already in the PDF (V5-24 security table: "email badalne se pehle purane
  email par OTP"; Common p3: profile edit, own email). Flow: Settings > profile > new email; code to the OLD email first, then a
  code to the NEW email; both right = the email changes. The old email gets "Your email was changed. Not you? Lock" (lock link);
  audit log entry; the new email must be a normal allowed address (not temporary, Gmail dot / plus normalised, not used by
  another account); same OTP rules as login (6 digits, 5 wrong = 15 min lock, hourly limit). Name, role, plan and data stay,
  because they hang on the internal account ID, not on the email.
- Phone change: NOT in the PDF; the owner decided to add it. Built later with the Super Admin and Support panels (Parts 2 and 9),
  because it needs their approval screen and the SMS OTP (not connected yet). Until then a phone number cannot be changed (the
  member asks Support). Rules fixed by the owner: the member sends a request with the new number (code on the new number when
  SMS is connected); a Super Admin or Support staff member approves; only then the number changes; once in 90 days; the old
  number stays "used" for the one-demo rule (V5-21); every change in the audit log; paid members are marked. No loosening.
- The main PDF is not edited (CLAUDE.md section 16: it is the fixed base; owner rules live in CHANGES.md and win over it). This
  entry and the CHANGES.md line are the written record that the owner decided both.

## Email change: technical choices (Phase 1.11e, 18 Dec 2026)
- API (login needed, deny-by-default): POST /account/email/send-old, verify-old (gives a 10-minute one-time step-1 proof),
  send-new (only with that proof), confirm (new email's code). Codes use the normal OTP service with two own purposes
  (EMAIL_CHANGE_OLD / EMAIL_CHANGE_NEW), so login's limits apply unchanged (6 digits, 5 min, 30 s resend, 10 per hour,
  5 wrong = 15 min lock) and a login code can never be used here. No captcha in these steps: the member is already logged in
  (login passed the captcha) and step 1 needs the code from the current email; the per-route rate limits stay.
- No enumeration: "this email is used by another account" is said only after the new email's code was right (the person has
  proven the address is theirs). Temporary addresses: the website says only "use another email" (owner rule 16 Dec).
- On change: email + normalised email + "verified at" are set; the Google link is cleared, so Google login works only with a
  Google account of the NEW email (linked on its first Google login) and the old address cannot log in any more. Other
  logged-in devices stay logged in (they show the new email on the next refresh); the "Not you? Lock" link in the alert to the
  old email ends every session if it was not the member.
- Alert to the old email: one email in en / hi / gu (like the new-device notice), the new address masked ("ra••••@gmail.com"),
  lock button = the same "Aap nahi the?" lock as V5-23 (7 days). The audit entry `security.account_locked` now says where the
  link came from (`device_lock_link` / `email_change_link`). Own email colours (owner rule 17 Dec): code to the old email =
  purple with a warning line, code to the new email = blue, alert = magenta.
- Audit: `account.email_change` with the old address ENCRYPTED (never plain) so Super Admin can put it back after a lock (Part 2).
- One-demo rule (V5-21): the demo record keeps the email it was given with, so an old address that is freed by a change still
  counts as "had a demo"; phone + device stay the main checks.
- All roles can change their email here, Super Admin too (SUPER_ADMIN_EMAIL only makes the first Super Admin, so a later
  change does not make a second one).
- Closing the dialog after a code was sent asks first ("Stop changing email?", No = stay), like the login step (owner rule 16 Dec).

## Phase 1.12: security pass + live sync base (18 Dec 2026)
- CSP (V5-24, CLAUDE.md 20.7): every page gets a fresh nonce per request (`apps/web/src/proxy.ts`, Next.js 16 "proxy");
  script-src = 'self' + nonce + 'strict-dynamic' (the captcha script added by our own code is allowed, any other injected
  script is blocked); frames only Cloudflare Turnstile + Google reCAPTCHA (backup); connect-src 'self' + Turnstile + the
  Sentry address. style-src keeps 'unsafe-inline' because the locked UI uses style attributes (a nonce cannot cover them;
  style cannot run code). Static files get fixed CSPs (offline page: script-src 'self', its script is the file
  `public/offline.js`, no inline script (Semgrep refused HTML parsing for a hash); version file / offline script:
  default-src 'none'; service worker: default-src 'none' + connect-src 'self', because a worker's CSP also rules the
  worker's own fetches: without connect-src it could not save the offline page and never started (staging E2E caught it,
  fixed the same day, E2E test added)). Pages already render per request (they read the language / theme cookie), so the nonce costs
  nothing now. Part 4 (public website, Cloudflare cache / ISR) must keep the CSP: cached pages will use hashes instead of a
  per-request nonce (decided then). COOP same-origin added. API keeps helmet's defaults (JSON only).
- Request ID + logs (20.3): every API answer has X-Request-Id (a proxy's own ID is kept only if it looks like one); the same
  ID is in every log line, audit row and error report. Staging / live log JSON lines (Nest ConsoleLogger json) with one
  access line per request (request ID, member ID, route pattern, status, ms; never query, body, cookies, IP); health checks
  not logged. Error text is scrubbed (emails, phones, 6-digit codes, long tokens, addresses). "Kept 30 days" = the log
  store on Hostinger (Part 12); Render free keeps its own short history.
- Audit log base (V5-24, P1 Security): one writer `writeAudit` (apps/api/src/audit/audit.ts): only known action names (a
  typed list), details refuse keys that sound personal (email, phone, code, token, ip, ...; "...Encrypted" allowed), the
  request ID in a new column `request_id`. Every changing request of Super Admin / staff is logged by an interceptor
  (`admin.request`: method + route pattern + answer status, never the body), also when refused. The table stays
  append-only. The Super Admin screen to read it is Part 2 line 22.
- Sentry (V5-24 "Sentry alerts"): API `@sentry/node` (errors only: no tracing / OpenTelemetry, no request data, no
  breadcrumbs, no source lines; user = ID only; texts scrubbed); website `@sentry/browser` loaded only after the page is
  ready (first load unchanged), errors only (no screen recording, no breadcrumbs), addresses without query, texts scrubbed;
  the error page sends its Error ID with the report. On only when SENTRY_DSN (Render) / NEXT_PUBLIC_SENTRY_DSN (Vercel)
  is set; without it the API logs a startup warning (not a failure, so deploys are not blocked while the owner makes the
  account); a wrong value stops the start. Server-side errors of the website (rare: pages are thin) stay in the Vercel log
  with the same Error ID (digest); adding @sentry/nextjs would wrap the whole build, not worth it now.
- Live sync base (CLAUDE.md 20): GET /api/v1/live (Server-Sent Events, login needed). Events carry no data, only what to ask
  again: "session" (logout everywhere, device lock, account lock, account delete) and "account" (email changed). The panel
  (AppGate) opens it; only after the server's "ready" event does it pause its 30-second check (proof that events come
  through every proxy); a dropped line = the 30-second + focus check again. Opening / keeping the line is NOT "use" of the
  login (`@SessionNoTouch`), so the admin 30-minute idle logout still works. 25 s ping, 30-minute line life, max 10 lines per
  member (429). One API copy now: the event bus is in memory behind a two-function interface; Redis pub/sub is the same
  interface later (SCALE-PLAN, more than one API server). GET /api/v1/live/probe (public, no data): "ready" then "done"
  3 s later, so staging / the live server can prove the proxy streams (Vercel rewrite now, nginx later). The device that
  deletes its own account keeps its "Delete request sent" message until OK (`holdLiveLogout`).
- Idempotency (CLAUDE.md 21.6): changing routes of a logged-in member take an `Idempotency-Key` (UUID): the same key again =
  the first answer again, the work is not done twice; running = 409; another route = 422; a failed first try frees the key.
  Keys are per member (table `idempotency_keys`, row-level security, 24 hours). A CI test makes every new changing member
  route either @Idempotent() or listed with a reason (logout / logout everywhere / delete end the session, so a repeat gets
  401; 2FA start and email step 1 answers hold a secret / proof that must not be stored). Login steps before a session
  (send code, verify, register, Google) take no key: they set cookies and a code works once; the website never resends them.
  The website sends one key per change and tries once more with the same key when the network drops (account routes only).
- Timeouts + retry (21.6): every outside call already had a timeout; now one more try where it is safe: Turnstile check
  (Cloudflare's idempotency_key makes a repeat of the same token safe), Google token exchange only when Google answers busy
  (429 / 5xx: the one-time code was not used), email only on network trouble / "try later" (4xx SMTP). A clear refusal is
  never repeated. If a provider is down the rest of the app works and the person sees a plain message (existing behaviour).
- CI speed budget (21.7): (1) API p95 test on the CI database (health < 50 ms, login options / session / profile < 150 ms;
  200 requests, 10 at once; measured locally 15-47 ms). (2) Public pages (/, /login, /register) in a phone browser under
  Lighthouse's own phone conditions (Slow 4G 150 ms / 1.6 Mbps, CPU 4x slower), empty cache: FCP < 1.8 s, LCP < 2.5 s,
  TBT < 200 ms, CLS < 0.1 (Lighthouse "good" lines), first visit < 600 KB, our own JavaScript < 220 KB (measured locally:
  FCP / LCP ~0.7 s, TBT ~60 ms, 235-291 KB, JS 156-171 KB). Both run in the existing CI jobs, a fail blocks the merge.
  Why not the `lighthouse` package: our supply-chain rule (pnpm trustPolicy no-downgrade) refuses it, because its
  puppeteer-core version lost the trusted-publisher signal; the same conditions and thresholds are measured with
  Playwright's Chromium directly. Budgets get tighter / more pages with each Part.

## Owner rules 19 Dec 2026 (after the owner's full QA of Part 1)

- 2026-12-19 Owner: everything built so far (1.1-1.12) is QA-tested by the owner and OK. PROGRESS Part 1 lines 22, 29,
  33 ticked; line 30 stays open only because the owner put Sentry on hold (the code is in; it starts when the DSN keys
  are set); line 21 waits for the inquiry form, line 28 for the company details, 3 / 4 / 5 / 31 / 32 / 34 run in every Part.
- 2026-12-19 Owner rule (OTP email): the code is on ONE line on every phone, and the "double tap the code" hint is
  removed. Reason: email apps allow no copy button and Gmail's double tap zooms; the code is one unbroken number (a long
  press selects all of it) and it is also in the subject. Technical: 30px digits, 6px gap, `white-space: nowrap`, fits a
  320px screen inside Gmail's margins.
- 2026-12-19 Owner rule (reserved old emails, owner picked "hamesha"): when an account changes its email, the old email
  stays reserved for that account for ever. No new account can register with it (`EMAIL_RESERVED`, "Email used before.
  Use another.", also in the early check; told only after the email was proven, so no enumeration) and no other member
  can change to it (`EMAIL_TAKEN`). The same account may take it back (its reservation is then removed and the email it
  leaves is reserved). Only Super Admin can free it (Part 2 line 23: reason + 2FA + change log). Freed or not, the demo
  memory still blocks a second free demo. Technical: table `retired_emails` (keyed hash 'retired-email' of the
  normalised email, never the plain email; account id; RLS own rows; FOREIGN KEY ON DELETE CASCADE, so the future final
  delete frees them). Changes made before 19 Dec are not back-filled: the old address of those changes is only in the
  audit log (encrypted) and there was only the owner's test data.
- 2026-12-19 Owner decision (after the final delete, Part 2 / 10): the same email / phone may make a new account later,
  but never a second free demo (`demo_grants` has no foreign key and stays). Until the final delete, a deleted
  (CLOSED) or locked (SUSPENDED) account keeps its email and phone, so they cannot make a new account.
- 2026-12-19 Owner OK (staging only): the owner's deleted / locked test accounts were cleared once by the migration
  `20261219110000_staging_test_cleanup`, so the same emails / numbers can be tested again. Done like the future final
  delete: name / email / phone / city / Google id / 2FA secret removed (email becomes `removed-<id>@aangan.invalid`),
  devices and reservations removed, open delete requests marked DONE, one audit row each (`system.test_account_cleared`);
  consents, audit log and demo memory stay (append-only / no second demo). There is no live database yet, so it touches
  only staging; on any new database it changes nothing. Super Admin / staff are never touched. Statement by statement
  (Prisma runs migration statements one by one: a temporary table vanished, so each step repeats the same condition and
  the users row changes last).
- 2026-12-19 Owner rule (owner guide): `docs/Aangan-Kaise-Chalta-Hai.md` + `.pdf` = one living guide in simple Roman
  Hinglish, panel by panel: every built screen, how it works, how the owner checks it, with screenshots. Updated at the
  end of every phase (CLAUDE.md section 22). Technical: Markdown source (readable on GitHub) -> PDF with
  `python3 tools/md_pdf.py <md> <pdf>`; screenshots by `pnpm --filter @aangan/e2e guide:shots` (e2e/guide, local stack
  with the Turnstile test keys, never in CI) into `docs/owner-guide/img/` (JPEG, small). The PDF font has no Devanagari /
  Gujarati, so the guide writes "Hindi / Gujarati" in Latin letters.
- 2026-12-19 Owner rule (common checklist): `docs/SaaS-Common-Checklist.md` + `.pdf` = the product-independent rules
  (security, login, validation, speed, testing, CI, owner workflow) learned in Aangan, written in English for Claude
  Code with a Roman-Hinglish "how to use" for the owner. Updated whenever a new common rule appears (CLAUDE.md section 22).

## Owner rules 20 Dec 2026

- 2026-12-20 Owner: the owner guide `docs/Aangan-Kaise-Chalta-Hai.md/.pdf` gets NO new screenshots. It explains only how
  each functionality works (in words) and how to check it. The pictures added up to 19 Dec stay (owner: "koi baat
  nahi"). The guide screenshot test `e2e/guide/owner-guide.spec.ts` is kept only for those old pictures; no new shots.
  The Testing PDF still has its screenshots (CLAUDE.md sections 9 and 18). Why: the owner asked only for a functionality
  explanation; the screenshots were added without his permission.
- 2026-12-20 Owner: never do anything extra without his permission (pictures, new sections, new files, new kinds of
  content). In doubt, ask him in one line first. Written in CLAUDE.md section 22 point 3.

## Sentry (19 Dec 2026)

- Owner turned Sentry on. Free Developer plan (14-day trial with no limit, then 5,000 errors / month free; no card, so no
  charge). Data region: EU (Germany); India is not offered and EU has the strictest privacy rules. 2 projects:
  `node-nestjs` (API, Render `SENTRY_DSN`) and `aangan-web` (website, Vercel `NEXT_PUBLIC_SENTRY_DSN`, Config type, not
  Secret: it is public in the browser anyway). Alerts "High priority issues" (new, regressed, escalating) by email.
  Products: only Error monitoring (no session replay: privacy; no profiling: usage-based cost). No GitHub repo connected
  to Sentry (least access). The "Copy prompt" coding-agent setup was not used: it carries a login code for the account.
- Not checked end to end from Claude's container: its network does not allow *.sentry.io, so the website's test report
  was refused there. Setup is proven by the API startup check and the website CSP; the first real error will show it.

## 2FA recovery (owner approved 21 Dec 2026)

- Approved by the owner (was a suggestion): backup codes + Super Admin reset of a member's 2FA, built in Part 2 (PROGRESS
  Part 2 line 24). Backup codes: 8-10 one-time codes shown once when 2FA is turned on (and on "make new codes"), stored
  only hashed; one code instead of the authenticator code at login, each works once. Super Admin reset: reason + his own
  fresh 2FA + audit log; the member makes a new authenticator at the next login. Until then the owner keeps Google
  Authenticator's cloud backup on (told 20 Dec).
- Device limits per role (owner asked 21 Dec): already in the PDF (V5-23), Part 2 line 21 "role-wise device limit";
  defaults stay 1 phone + 1 computer (business, Super Admin, staff) and 2 devices of any kind (customer).

## Phase 2.1: Super Admin members + approvals (22 Dec 2026)

- Part 2 is built in 7 small phases (list in PROGRESS "Agla kya hai"). Listing lines wait for listings (Part 3).
- The members list holds only the 5 member roles. Super Admin / staff accounts are not listed and cannot be changed there
  (404); staff management is line 19.
- Approve = the role's demo from today (counted as this person's one demo, V5-21) or "open without demo". Reject = the
  account stays Pending, leaves the queue and can still be approved later; nothing is deleted.
- Suspend / Block / Open again need a reason (3-200 letters) and an authenticator check from the last 5 minutes (V5-24);
  approve / reject are daily work and do not. Opening again returns the exact earlier state (`status_before_hold`), so it
  never gives free access and never makes a demo longer.
- A suspended / blocked member stays logged in but sees only "Account is closed" (Common p3).
- Live event `approvals` refreshes open Super Admin screens; the phone notification for it is Part 10.
- Phone search needs all 10 digits: numbers are encrypted, only their keyed hash can be looked up. The full phone is shown
  only on the member's page, never in the list. Name search stays plain until the one SearchService of phase 2.7.
- `RolesGuard` (deny by default) + role x route test for every `/admin` route; row-level security checks the role again.
- Offline page: it asks our own `/app-version` every 3 seconds and reloads only when that answers. The browser's `online`
  event alone came too early once in 6 staging runs and left the page stuck (found by the staging check, 22 Dec).
- Lists: cursor pages of 20, total only on the first page, a test that a full page costs no more queries than one row.

## Owner rules 22 Dec 2026 (V5 points 33-35, dashboard, way of working)

- V5-33 Super Admin > Members is built from the 4 photos in `design-reference/superadmin-members/` (now locked).
- Owner answer (22 Dec): on a phone the member card has a small line "Full details" at the very bottom; it opens the
  member's page with Suspend, Block, Call and History. On a computer these are in the ⋮ menu of the table line.
- V5-34 rule for every future screen and V5-35 records per page: CLAUDE.md section 3.
- Every panel's dashboard is the last phase of its Part, real data only: CLAUDE.md section 6. Super Admin has no locked
  dashboard; the owner gives a photo before phase 2.7.
- No new phase or job without the owner's "haan"; what every last message must say: CLAUDE.md section 19. This replaces
  "the next phase starts without waiting for his OK" (16 Dec).

Technical choices (Claude):
- Page numbers without a full offset (section 21): the screen asks "after this member", "before this member" or "the last
  page"; a jump of a few pages skips at most 3 pages from there (`apps/api/src/common/list-page.ts`). So page 1, the last
  page and every number shown are fast also with lakhs of members. Only the page numbers near the open page are shown.
- Page numbers are always shown, exactly in the middle, also with one page (owner, 22 Dec, after his test).
- Members: the newest member on top. Approvals: the one who waits longest on top.
- Records per page is saved in the member's account (`users.rows_per_page`), so it is the same on every device; the
  database allows only 10 / 20 / 50 / 100 and the API checks the role's own list (400 `PAGE_SIZE_NOT_ALLOWED`).
- The list sends only a shortened email (rajesh•••@example.com); the full email and phone come only when a card is opened.
- The table is shown from 1200px width; between 900 and 1200px (small laptop, tablet) the member cards in two columns,
  because the table would be too tight.
- "Review" = Super Admin has not decided yet. A rejected member stays Pending, shows "Rejected" and "View"; approving
  later is on the full page, as before.
- New colour tokens from the photos: warnSoft, warnLine, flagInk, rowTint; Suspended / Blocked are red, Closed is grey.

## Owner rules 22 Dec 2026, second part (Approvals design, cards, one-line email)

- The four cards on Members are tappable: Total = all, Waiting = the Approvals page, Active and Suspended / blocked = the
  list with only these members. (Was a suggestion; the owner said yes.)
- Approvals is built from the 4 photos in `design-reference/superadmin-approvals/` (now locked), web and phone.
- Members on a phone: all members as lines in one card, no separate card for each member.
- Members on web: "Action" in the middle over its buttons; the 3-dot menu is gone, a round arrow button is in its place.
- The email under the name is always one line: the text gets smaller down to 10px, then ends with "…".
- "Approve selected" (several members at once) came with the photo; it is the PDF's "Bulk actions" (P1), for Approvals now,
  the rest in phase 2.2.

Technical choices (Claude):
- The arrow on Members web opens the member's full page (Suspend, Block, Open again, Call, History), so nothing that was in
  the 3-dot menu is lost. The arrow in Approvals opens the member card in the middle (phone, email, Approve / Reject).
- Members on a phone keep the coloured status as the third line; in Approvals the third line is the warning.
- Only a member without a warning can be ticked; members with a warning are decided one by one. The server checks this again
  (still waiting, no warning, not rejected), skips the others and says how many. Each member gets the demo days of the own
  role; each one has an own audit entry and live event. Max 100 at once (one page).
- "Check these first" on web shows page numbers only when there is more than one page (the photo has none).
- Status in Approvals on a phone: All / Check these first / Ready to approve.
- The web layout of Approvals is shown from 1200px width, like the Members table; below that both show the phone list (this
  replaces the two-column cards between 900 and 1200px).

## Owner rule 22/12/2026: date format

- Every date is DD/MM/YYYY (17/12/2026), no month names, the same in all languages. It wins over the locked photos and files
  ("20 Dec, 11:05" in the Approvals photo, "12 December 2026" on Terms), which stay as they are as a reference.
- Technical (Claude): one place in the code, `apps/web/src/lib/date.ts`; a test fails when a screen formats a date itself. The
  database and API keep ISO dates. "Today" / "Yesterday" stay, they are in the owner's photos. Old entries in this file and
  old Testing PDFs are not rewritten.

## Owner rule 22/12/2026: email locked while its code is on the way

- Login: after "Send OTP" the email field is disabled, so a tap by mistake cannot change it. "Change email" opens it again.
- Registration (the owner left when and how to Claude): the same from "Send code" on, and also after "Email verified" (also
  when the email came verified from login or Google); after "Change email" it must be verified again.
- Technical (Claude): the link stands in the label's line, outside the text flow, so the locked layout does not move. The
  typed text stays, to correct one letter. "Change email" after "No account" also forgets the proven email of that browser.
  The cursor goes to the code box after sending in Login too (Registration did it already), as the locked field cannot
  keep it. The server was safe before: a code only ever works for the address it was sent to.

- Settings > Change email, new email step (owner said yes, 22/12/2026): the same lock. The link is called "Edit email" there,
  because the dialog and its main button are already called "Change email"; it stands at the right end over the Send button,
  so it fits on 360px in all 3 languages. "Edit email" also ends the 30 second wait on the screen (it was for the other
  address; the server keeps its own limits).

## Owner changes of 23/12/2026 (6, all approved in chat)

1. Login: "Welcome back" and the line under it are centred (only this card; the authenticator card stays as it was).
2. Delete account is not shown to Super Admin and staff. The server refused it already (`DELETE_NOT_ALLOWED`).
3. No wasted OTP: "Change email" / "Edit email" without a real change sends no new code. Technical (Claude): "the same" is
   compared like the server does (`normalizeEmail`), so other capitals or Gmail dots do not count as a change. The code box
   (or "Email verified") stays while the email is the same, and comes back when the first email is typed again. Leaving the
   field unchanged locks it. "Send" and "Resend" are two separate buttons, so one tap cannot turn from one into the other.
   "Resend" stays, for a code that never arrived.
4. Terms / Privacy: a logged-in member sees "Back to dashboard" (own dashboard), a visitor "Back to website". The login
   cookie decides at once, then the server confirms it.
5. Super Admin menu order: Home, Approvals, Members (side menu, phone bar and drawer).
6. "Manage account" is its own page (`/app/account`), apart from Settings, for every role. The PDF line "Delete account: only
   inside Settings" now means inside Manage account: still only for a logged-in member, never on a public page.
- Found while testing (older than these changes): on the authenticator card a Back within the first few milliseconds left the
  site instead of asking "Stop logging in?" (8 of 48 runs by a robot). The guard is now set before the card is painted
  (`useLayoutEffect`): 0 of 96.
- SUPER_ADMIN_EMAIL on Render is not updated by an email change, and need not be: it only makes the first Super Admin in an
  empty database. The owner was told to put the new email there when he likes.
- Terms / Privacy editor for Super Admin: approved, as its own phase 2.2a after 2.2 (3 languages, preview before publishing,
  old versions kept, members agree again).

## Back button asks before log out (owner rule, 23/12/2026)

- Cause: the login page lay in the browser history behind the dashboard, so the last Back showed the login card although the
  member was still logged in.
- Back works as always between screens. The first panel screen of a visit gets two history entries, a marked one below; the
  last Back lands on the mark and "Log out?" opens (`lib/panel-back.ts`, `BackGuard`). It is in `AppGate`, so it also covers
  the waiting, demo-ended and blocked screens, and every panel built later.
- Bug found by the owner the same day (Android app, Google login): quick Backs went past the question to Google's page, still
  logged in. Two causes: the second Back came before the page could answer the first; and Chrome jumps over entries a page
  adds without a touch in between. Now: 10 layers instead of 1, answered by going forward and never by adding an entry, and on
  Android a CloseWatcher that takes the Back button itself while the question is open and before the first touch
  (`lib/back-guard.ts`, `useBackGuard`). The authenticator card uses the same hold. On leaving, the layers are taken away.
- Limit: no website can forbid Back completely. More than 10 Backs in the split second before the page answers would still
  get past; and iPhone / old browsers have no CloseWatcher, there Back before the very first touch is not held.
- /login asks the server once if somebody is logged in and then opens the panel: the safety net where a browser jumps over
  the mark, and for a typed address.
- Checked with the browser's own Back (Alt+Left in a real Chrome window), not only with a test robot's Back.
- Found by the CI run of this change, older than it: on a slow phone the cursor did not always go to the code box after "Send
  OTP" (13 of 48 with a 4 times slower processor; Login, Registration has the same line). Now an effect does it when the box
  exists: 0 of 48.
- Log out is one shared piece now (`useLogout`): menu, Settings, state screens and this question.

## Phase 2.1 closed and locked (owner, 23/12/2026)

- The owner tested Phase 2.1 (Members, Approvals), the email lock, the date format, the 6 changes and the Back button: all OK.
  Everything built so far is locked: change a finished screen or flow only when he asks.
- Part 2 lines marked done: 5, 7, 16, 25. Line 4 waits for the customer types (Part 3), 8 for 2.2, 15 for the switch in 2.3.

## Phase 2.2: Super Admin member tools + backup codes (23/12/2026)

- Backup codes: 10 codes of 10 digits, shown once (first setup, "New backup codes", "Change phone"), stored only as keyed hashes,
  each works once. Wrong backup codes and wrong app codes share one count (5 = 15 minutes).
- A login with a backup code is written in the audit log. It opens the login only: changes that need a fresh
  authenticator check still ask the app code. So a stolen backup code alone cannot block or merge members.
- "Change phone" (Manage account): app code or backup code, then the new QR + its code. The old phone works until the new
  one is confirmed. Needed for Super Admin and staff, whose two-step login cannot be switched off.
- Reset of a member's two-step login: reason + fresh check + audit; authenticator and backup codes go, all devices log
  out. Only for the 5 member roles; staff reset comes with the staff screens (2.5). If the Super Admin loses phone and codes both,
  nobody can reset it from the app: he must keep his codes.
- Log out one / all devices of a member: no reason and no code (nothing is lost, the member logs in again), but in the audit.
- Old emails: "Give back" makes it the login email again (the present one becomes the reserved one, all devices log out);
  "Free" opens it for anyone. A freed email of an account that had a demo stays in the demo memory: no second demo.
- Duplicate merge = the other account (same role) is closed for ever and points to the one that stays; its devices log out. An
  active account cannot be closed into one that is waiting, over or blocked.
  No data is moved, because members have no data yet: every later Part that gives members data (listings, leads, diary)
  decides there what moves. A test lists every table that belongs to a member and fails when a new one is not reviewed.
- Bulk Reject / Suspend / Block: up to one page, one reason, all in one transaction; members it cannot apply to are
  skipped and counted. Bulk approve stays in Approvals.
- Listing parts of lines 8 and 9 (bulk listings, change of listing owner) wait for Part 3.

## Phase 2.2 after the owner's test: 4 changes (owner, 23/12/2026)

- Backup codes can be saved as a file wherever they are shown: "Save as PDF", "Save as TXT", "Download both"; "Copy codes"
  stays. Made in the browser at that moment, nothing extra is sent to or kept on the server. No PDF library (login page stays light):
  its built-in fonts have only Latin letters, so the PDF is always in English; the TXT is in the member's language.
- Suspend = for some days: 3 / 7 / 15 / 30, another number (1 to 365) or "until I open it"; nothing is chosen beforehand.
  When the days are over the account opens by itself, back to its earlier state; demo time is not made longer. Block = no days,
  opens only when Super Admin opens it. The member sees "on hold until DD/MM/YYYY", "on hold" or "blocked"; "closed" stays for
  closed accounts. Accounts suspended before this change stay until opened.
- Opening by itself: the server looks every minute, and also when that member's screen or the Members list asks (the free
  server sleeps). One database question for all, safe with several servers; History says "Opened by itself".
- "It was not me" link on an account that is suspended for days: it no longer opens by itself, Super Admin has to look first.
- "Choose action" has "Open again"; every button shows how many it changes and is hidden when it fits nobody. Already
  suspended members keep their days. Suspend together leaves blocked ones alone (else a block would end by
  itself by mistake); on the member's own page a block can still be turned into a suspension.
- Bug (owner): after Google login with two-step login the login card showed for a moment before and after the code. The page
  now comes with the right card, and the entry in the browser history keeps the router's note, so the page is not loaded again.

## Phase 2.2 closed and locked (owner, 23/12/2026)

- The owner tested all of Phase 2.2 (member tools, backup codes, the 4 changes): all OK. Part 2 lines marked done: 23, 24. Lines 8 and 9
  wait for their listing parts (Part 3).

## Phase 2.2a: Super Admin edits Terms / Privacy (23/12/2026)

- One version number for both texts: a member agrees to both on one screen. The migration writes the text that was live as version 2
  (12/12/2026), word for word, so nobody is asked again only because of this phase. New versions: 3, 4, ...
- The texts are sections (heading + points), each section with its three languages side by side, so a section can never be missing in
  one language only. Saving half is allowed (draft); publishing is refused until every section is complete in all three languages.
- One draft on the server, seen only by Super Admin (he can start on the phone and go on at the computer). Every save carries the
  number of the draft it was made on: changed meanwhile in another window = refused, nothing is overwritten. Leaving a half-typed
  section with Back keeps it in the draft; X / Cancel asks first.
- Publish: fresh authenticator check (5 minutes) + audit log. Published versions can never be changed or deleted (database trigger).
- Every publish makes every member (staff too) agree again, at the next open or when the screen comes back to focus.
  Not pushed to all open screens at once: thousands of members would load at the same moment. Super Admin is not asked: it is his text.
- Text still in [brackets] (company name, address, ...) is shown as "Fill the [ ]", but does not stop publishing: the owner can fill
  it himself now, step by step.
- Entry: Settings > Legal, only for Super Admin (menu stays Home, Approvals, Members). /terms, /privacy and the dialogs of login /
  registration always show the live version.
- E2E: publishing changes the consent of every member in the test database, so these tests run alone after all others
  (`policy-publish.spec.ts`, own Playwright projects). Staging tests never publish.
- Older bug fixed: the tick boxes of "Our terms have changed" were as wide as their tap area.

## Phase 2.2b: Terms / Privacy in English only, small fix without asking again (owner yes, 23/12/2026)

Owner: (1) he writes only English; no Hindi / Gujarati fields; both are made automatically. (2) Preview shows all three languages, only
to read. (3) On publish he chooses "All members agree again" (chosen already) or "Small fix, do not ask again".

- Changed the same day (owner, 23/12/2026): the free translation may end one day, so he can always write all three languages himself. Every
  section (new or old) first asks the way: "Automatic" or "I write all three myself". A new section has nothing chosen and
  shows its fields after the choice; an old one opens with "Automatic", or by hand when a language is only half written.
- By hand: saved word for word, the translator is not asked. An incomplete language can stay in the draft; publishing waits. The
  translator later fills only a language that is wholly empty, never his own words. Correcting a word by hand counts more than the
  live text when that section is changed automatically later.
- Translator: Google Gemini with a key from Google AI Studio, behind an adapter (`apps/api/src/translation`), like captcha and email.
  First built with Google Cloud Translation; changed the same day, because Google Cloud wants a credit card and the owner has none.
  The AI Studio key is free without a card. On the free plan Google may use the sent text to improve its products: we send
  only new lines of the Terms / Privacy, which are public anyway, never member data.
- No model name in the code: Google changes its models often. The adapter reads Google's list, takes the newest Flash models and
  goes to the next one when one is busy, not free or answers wrongly (25 s each, 50 s together).
- An answer is taken only with the same number of lines and in the right script; else "Translate again".
- Our own counter (`translation_usage`, only a number per month, never a text) stops at 450,000 letters: a brake if the key ever gets a
  bill behind it.
- Only new English lines are translated. Every line that already has its Hindi and Gujarati (draft or live text) keeps them word for word, so
  the locked human translation stays, and deleting a line or a section needs no translator.
- Our name is never translated by the machine (आंगन / આંગણ is put in by us), nor email addresses and links.
- Translator down / no key / free amount used up: the English is saved, the section shows "Not translated yet", publishing waits,
  button "Translate again". The outside call runs outside any database transaction.
- `GEMINI_API_KEY` is optional: missing or refused never stops a deploy or a restart (only this one screen needs it); the
  hourly provider check shows it in /health/ready (`translation`: ok / fail / off) and logs the Super Admin alert.
- `policy_versions.ask_again` (default true). A consent is enough when it is for the last version with ask_again = true or any later
  one. So a member who agreed before a small fix is not asked; one who never agreed to the last big change still is. The choice is in
  the audit log. Every open of the question starts with "All members agree again" (the legally safe one).

## Closed account: open again for 30 days (owner yes, 23/12/2026; built in Part 10, line 16)

- An account closed as a duplicate can be opened again for 30 days, only by Super Admin. This changes "closed for ever" of Phase
  2.2 once it is built; until then a closed account cannot be opened. It uses the "soft delete + 30 days restore" of the PDF
  (Master Control), which is for any member, so an original account closed by mistake is covered in the same way.
- Unchanged (owner, 19/12/2026): after the final delete the same email / phone may make a new account, never a second free demo by
  itself: it waits for approval with a red flag, and Super Admin decides.

## Translation provider switch (owner yes, 23/12/2026; built in Part 10, line 25d)

- Super Admin chooses the translation company (Google, a second one, Off) like captcha and email: 2FA confirm + change log. Keys stay in the
  hosting Environment Variables, never in the panel. A company that is not in the list yet needs a new adapter first.

## Super Admin adds a member himself (owner, 23/12/2026; Part 10, line 16a; explained, his yes on 30/12/2026)

- Owner: role, name, phone, email and city, typed in by Super Admin. Not in the PDF, not built yet. The whole flow
  was explained to him again before his yes.
- **Owner, 30/12/2026: "Haan, member jodna rakho": yes to this flow, built in Phase 10.7.** The same checks as the registration (one email / phone = one account, one free demo); Super Admin
  chooses demo or active; the member gets an email and logs in with an email code or Google (no password, and that login
  verifies the email); the member ticks Terms / Privacy himself at the first login, nobody can agree for him; audit log.
- Staff accounts are something else (Phase 2.5). The Demo Invite Link (Phase 2.3), where the member fills in the form himself, stays.

## Idle logout of Super Admin / staff: only a person counts as use (owner yes, 23/12/2026)

- Found while explaining Remember me: an open panel kept its own login alive. Two ways: (1) live line down = the 30-second check
  renewed the 30 minutes every time; (2) also with the live line working, a live event ("approvals", for example a new member)
  refreshed the open list, and that renewed them too.
- Now the website marks what the screen sends by itself (`X-Aangan-Background: 1`): no tap, key, typing, scroll or coming back to
  the page in the last minute (`apps/web/src/lib/activity.ts`, set in `api()` for every request, so new panels need nothing).
  `SessionGuard` answers such a request but does not renew the login, the same as `@SessionNoTouch` of the live line. The mark
  can only end a login sooner, so a false one is harmless.
- The other way round: reading or typing a long text sends nothing, so an admin at work could be logged out. While he is active the
  panel now tells the server every 30 seconds (Super Admin / staff only).
- Idle logout comes up to 1 minute later than 30 minutes (the "last minute" above). Opening the page counts as use, also the
  automatic reload after a new version (once per release).
- Members with Remember me: the same mark; opening or using the app gives the full days again, as before.

## "Kya bana, kya baaki" list for the owner (owner yes, 23/12/2026)

- One PDF, `docs/Aangan-Kya-Bana-Kya-Baaki.pdf`: per panel what is built, what is left and the order, without technical words. PROGRESS.md stays
  the source; one item here = one checklist line there. Super Admin has two sections (Part 2 and Part 10), as in the build order.
- The order inside a panel that has not started is not decided yet; the list says so.

## Part 11 Payment: plan and rules (31/12/2026, ONLY the chat that gets his master prompt)

**Part 10 (10.1 to 10.14): owner OK, 31/12/2026** ("everything went through QA testing and passed"); all advice accepted. The panel is locked. In the same message he asked for the
master prompt of Part 11: one phase starts, everything is green everywhere, only then the next. 10 phases, 11.1 to 11.10: "Part 11 ke phase" in PROGRESS.md.
Rules 1 to 6, 13 and 14 of "Raat ka kaam: Part 5 Broker panel" count here word for word, with 11.x for 5.x and "Baad me poochna hai (Payment)" for the questions; "Live" = the Hostinger server and the
GitHub check "Website" green, and `tools/main-is-green.sh` green before the next phase starts. One hourly reminder into the chat that builds it, deleted at the end (its id: `trig_01FuRKwzM1BK2Btd5FSUpSBN`, made 31/12/2026). In place of its rules 7 to 12:

7. **Plans, his question of 31/12/2026: "can I choose myself which role gets how much in the 499, 599 and 699 plan?" Answer: yes, this is what is built (11.1, 11.2).** Every role has its own three plans;
   Super Admin fills in for each: name (3 languages), price, days, ON / OFF, the numbers (properties, projects, team members, leads, photos, video minutes) and ticks which features of that role's panel are in it
   (the list `FEATURES` of 10.5). A change needs reason + authenticator code, change log, "Put it back", "Reset to default". It counts for new purchases and renewals; who has paid keeps what he bought until
   his days are over. Which rule wins stays as in the PDF: member > plan > role > everybody. A plan only takes away or opens what the role may do; it never opens another role's panel.
8. **Never for money and on no plan:** approval, Verified / RERA badge, private data of others, agreements and their proof, help / tickets, own data and its export, log out, delete account; the fair turn of the brokers
   (V3-5; only the 2 "Featured" places are paid). Free is only for customers; a business role has its demo and then needs a plan (his word of 25/12/2026).
9. **Starting values (his word: "put any for now, I change them in the panel"):** Customer Free 0 / Normal 499 / Premium 599; Broker, Builder, Developer, Vendor Basic 499 / Normal 599 / Premium 699; 30 days each. The numbers and
   ticks of the start are chosen by Claude Code, rising from plan to plan, and written under the questions; Premium has every feature. Places (Featured, banner, event) get a starting price too.
10. **UPI ID of the start is only a sample and cannot take money.** A made-up ID could be the real one of a stranger. So as long as the sample stands there: test accounts can go through the whole flow, a real member sees "Payment starts
   soon" + Help and is never asked to pay, and Super Admin sees an orange strip "Put in your own UPI ID". The moment he saves his own ID (code + change log) it opens for everybody. No real member's plan or state is
   changed by us: who is Active now stays as he is, who is in his demo keeps his days.
11. **Money:** tests first. The amount is always worked out on the server, in whole paise, never taken from the screen. One bill = one payment; one UTR once (the database refuses the second, also at the same second); idempotency; a
   gateway answer counts only with the right signature and once; Test and Live never mix; test accounts' payments never count in income, bills or numbers. A payment or a bill is never edited or deleted, only its state goes on
   (a list of all states, everything else is refused). Only Super Admin changes method, keys, plans, prices; the Finance Manager sees payments and bills and may press "Payment received" / "Not received"; no other staff.
   Aangan takes money only for its own services, never for a property or between members (V4-1, V5-17).
12. **Keys of Razorpay / Cashfree** are typed into the locked screen by himself (V5-17), stored encrypted with the key of the server, shown as ****, never in answers, logs, exports or the settings file. He has no account there yet: both adapters are built and
   tested against their official documents with signed test messages, and stay "not set" (cannot be chosen) until he puts keys in and the "Rs 1 test payment" goes through. The guide says honestly that no real payment was tried.
   The locked screen `design-reference/SuperAdmin-Payment-Settings.html` is copied exactly; the other screens follow CLAUDE.md section 23.
15. **Not in this Part, only questions with advice:** GST on bills (his CA), refunds (the PDF has no refund flow; staff never), coupons, automatic monthly payment, commission through Aangan. The bill says what was bought, for whom, when, how paid and its number; no GST number until he gives one.

### Baad me poochna hai (Payment)

1. (11.1) **Kis plan me kitni ginti?** Shuru ki ginti maine rakhi hai: Broker Basic 25 property / 100 naye customer mahine me, Normal 100 / 300, Premium koi seema nahi. Builder 3 / 10 / be-had project, Developer 3 / 10 / be-had, team 5 / 15 (Developer 10 / 30) / be-had. Vendor 50 / 200 / be-had customer. Customer Free 3 property, Normal 10, Premium be-had. Photo 15 / 25 / 40 (Vendor 30 / 40 / 50), video 4 / 6 / 10 minute. Salah: inhi se shuru karo, Settings > "Plans and prices" me kabhi bhi badal sakte ho.
2. (11.1) **Mahine ki customer ginti poori ho jaaye to?** Abhi: naya customer khota nahi, "Waiting" me rukta hai (naam aur number band), 1 tareekh ko ya bada plan lene par apne aap khulta hai. Jisne poocha use member ka number milta hi hai. Salah: aise hi, isse bada plan lene ka kaaran banta hai aur customer ka nuksaan nahi.
3. (11.1) **Customer ki ginti me kya nahi ginte?** Jo member ne khud likhe, aur jo broker laaya. Salah: aise hi, sirf Aangan se aaye customer gino.
4. (11.1) **Jise aapne bina plan ke Active kiya hai, uski seema?** Abhi koi seema nahi, jaise pehle tha. Salah: aise hi rakho jab tak plan bikna shuru na ho; phir unhe plan lene ko kaho.
5. (11.2) **Kis plan me kaunsi suvidha?** Shuru ke tick maine rakhe hai. Broker: Basic me Customers aur Diary, Normal me + Deals aur Broker Network, Premium me + Reports. Builder: Basic me Team aur Locker, Normal me + Brokers aur Vendors, Premium me + Reports. Developer: Basic me Search, What I need, Land aur Locker, Normal me + Brokers aur Vendors, Premium me + Money aur Reports. Vendor: Old work Normal se. Customer: Free me bhi sab (unse kuch wapas nahi liya). Salah: inhi se shuru karo, "Plans and prices" me tick kabhi bhi badal sakte ho.
6. (11.2) **Jo kabhi plan se band nahi hota:** property / project / dukaan, poochhtaachh, profile, agreement, madad, dost bulana, apna data. Salah: aise hi, kyunki inke bina member ka kaam hi ruk jaata hai.
7. (11.2) **Jiska plan chhota hai uske purane kaagaz ya deal?** Kuch mita nahi, sirf page par taala lagta hai; bada plan lene par sab waisa hi khulta hai. Salah: aise hi.
8. (11.3) **Reset to default UPI ID ko namoone par le jaata hai:** tab payment sab ke liye band ho jaata hai, jab tak aap apna ID wapas na daalo. Card yeh pehle batata hai. Salah: aise hi, galat jagah paisa jaane se behtar hai ki payment ruke.
9. (11.3) **Razorpay ya Cashfree me khaata?** Zaroorat abhi nahi: UPI se kaam chalega (bina kharche). Jab roz bahut payment aane lage tab ek khaata banao (dono har payment par lagbhag 2% lete hain). Salah: abhi sirf UPI.
10. (11.4) **Plan kis din se chalta hai?** Pehla plan ya usse bada plan: UTR daalte hi turant. Wahi plan aage badhana ya chhota plan: abhi wale plan ke aakhri din ke baad, taaki khareede hue din khote nahi. Salah: aise hi.
11. (11.4) **Ek waqt me ek hi payment jaanch me.** Jab tak aap use dekh nahi lete, member doosra plan nahi le sakta. Salah: aise hi, warna ek hi paisa do jagah gina ja sakta hai.
12. (11.4) **Galat UTR likh diya to?** Member use khud theek kar sakta hai jab tak aapne dekha nahi; 24 ghante wahi rehte hain. Salah: aise hi.
13. (11.4) **Bill ka number** INV-1001 se shuru hota hai, test accounts ka alag TEST-1001 se. Salah: aise hi. Agar aapke CA ko koi aur tareeka chahiye (jaise saal ke saath), Part 12 se pehle bata do; bane hue bill ka number kabhi nahi badalta.
14. (11.5) **Bada plan lene par purane plan ke bache din?** Bada plan turant chalu, purane ke bache din uske baad chalte hain, kuch khota nahi. Salah: aise hi.
15. (11.5) **2 baar se zyada "Nahi mila" ke baad:** us member ka plan UTR daalte hi chalu nahi hota, aapke "Payment received" ke baad hi. Ek sahi payment ke baad ginti phir se shuru. Salah: aise hi.
16. (11.5) **Test accounts ke payment** alag button "Test accounts" me hain, asli list aur ginti me kabhi nahi. Salah: aise hi.
17. (11.6) **Razorpay ki khabar test server tak nahi pahunchti** (woh sirf saaf pate par bhejta hai, hamara test pata ":8443" wala hai). Isse kuch nahi rukta: Aangan khud har minute company se poochta hai. Live server par dono raaste chalenge. Salah: aise hi.
18. (11.6) **Company chalu hone par UPI (QR) band?** Ek waqt me ek hi tareeka (PDF V5-17). Company ke page par bhi member UPI, card aur net banking se de sakta hai. Salah: aise hi.
19. (11.7) **Bill par company ka naam, pata aur GST number?** Abhi bill par sirf "Aangan", kisne diya, kya kharida, din, rakam, tareeka aur number hai; GST ki koi line nahi. Salah: apne CA se poochkar naam, pata (aur GST number ho to woh) bata do, main bill par jod
    dunga. Tab tak yeh "payment ki raseed" ka kaam karta hai.
20. (11.7) **Finance Manager khud "Payment received" bole?** PDF me haan hai (V5-18 "Super Admin / Finance"). Salah: haan; har baar uska naam aur waqt payment par likha rehta hai. Tareeka, keys, plan aur daam sirf aapke paas.
21. (11.8) **Jise aapne haath se "Active" kiya tha aur jisne baad me plan kharida, uska plan khatam ho to?** Abhi: uska panel bhi band, kyunki ab woh plan wala member hai. Jisne kabhi plan nahi kharida aur Active hai, woh khula rehta hai. Salah: haan; khaas member ko
    aap "Make Active" se dobara khol sakte hain.
22. (11.8) **Customer ka plan khatam ho aur uski properties free plan ki ginti se zyada hon?** Abhi: jo live hain woh apne din poore hone tak live rehti hain, par nayi tab tak nahi dal sakta. Salah: haan, kisi ki property beech me na hatao.
23. (11.8) **Plan khatam hone par agreement?** Abhi: purane agreement hamesha khulte hain, mana aur khatam bhi kar sakta hai; naya agreement "Accept" karne ke liye plan chahiye. Salah: haan.
24. (11.9) **Paid jagah ke daam?** Abhi namoone: Featured property 199 / 7 din, project 499 / 7 din, dukaan aur broker 299 / 30 din, banner 999 / 30 din, event 499 (poora hone tak). Salah: Settings > "Plans and prices" > "Paid places" me apne daam daalo.
25. (11.9) **Demo wala member paid jagah le sakta hai?** Abhi: nahi, demo me sirf dekh sakta hai (V3-11 "jhalak"); pehle plan. Salah: haan, aisa hi rakho.
26. (11.9) **Customer bhi banner le sakta hai?** Abhi: haan, Featured property aur banner; event nahi. Salah: haan.
27. (11.9) **Members ke kitne banner ek saath?** Abhi: 5 paid banner (Aangan ke apne 8 alag). Salah: 5 kaafi hain, zyada hon to koi dekhta nahi.
28. (11.9) **Jiske paise aa gaye aur aapne uska ad baad me roka, ya usne khud hataya?** Abhi: app se paise wapas nahi hote; roka hua ad theek karke phir bhej sakta hai aur uske bache din usi ke rehte hain. Salah: haan; galti aapki ho to paise haath se wapas karo.
29. (11.9) **Featured property beech me bik jaye?** Abhi: jagah us property ki hai; bikne ya chhupne par Home se hat jaati hai, bache din doosri property par nahi jaate. Salah: haan.

## Part 10 Super Admin (rest): plan and rules (30/12/2026; nothing is built before his "haan")

He asked for the plan and said again: one phase starts, everything is green everywhere, only then the next. 14 phases, 10.1 to 10.14: "Part 10 ke phase" in PROGRESS.md.
Rules 1 to 6, 13 and 14 of "Raat ka kaam: Part 5 Broker panel" count here word for word, with 10.x for 5.x and "Baad me poochna hai (Super Admin, baaki hissa)" for the questions; "Live" = the Hostinger
server and the GitHub check "Website" green, and `tools/main-is-green.sh` green before the next phase starts. One hourly reminder into the chat that builds it, deleted at the end. (Its id: `trig_01PA21sBaLWNChaC13z3WG5y`, made 30/12/2026.) In place of its rules 7 to 12:

7. **Order:** notifications first (10.1, 10.2), because every later phase has something to tell; dashboard and the final check against the PDF last (10.14, owner rule 22/12/2026).
8. **Notifications (V4-11):** real Web Push, sent from the background queue. No name, phone or private word on a locked phone: the message says what happened, the rest is in the app. Nobody gets news of something he may not open.
   News of the account and of agreements cannot be switched off by a member. Keys only in the settings of the server.
9. **Every switch of Master Control** counts on the server, not only on the screen (tests first), needs a reason + authenticator code, stands in the change log, can go back, and has "Reset to default". Super Admin can never lock himself out: his login and
   Master Control are on no switch. Rights and row-level security stay as they are; a switch only takes away, it never opens data.
10. **"Broker Private Data" (V3-10):** OFF from the start; chosen brokers, reason + authenticator code each time, each look in the audit log. Staff never. Tests first, in the server and the database.
11. **Delete and restore:** 30 days, only Super Admin; after the final delete the rules of 19/12/2026 stay (never a second free demo by itself).
12. **Not now:** money for Featured, banner and events, plans and income cards (Part 11); an SMS / WhatsApp company (Phase 2): only the switch and the texts, never a dead button.
15. **Line 16a (Super Admin adds a member himself) is built in 10.7:** he said yes to the flow on 30/12/2026 ("Super Admin adds a member himself").

### Baad me poochna hai (Super Admin, baaki hissa)

**Owner, 31/12/2026: "Haan sab salah theek": yes to all 30, as advised.** They are decisions now; nothing had to be changed in the product. He has not tested Part 10 yet, so nothing is "[x]". Left to do later:
- 4: the key of Google reCAPTCHA before the launch (Part 12). 7: the real plans join "Features on and off" in Part 11.
- 14: before "Broker private data" is switched on for a real broker the first time: one line in the Privacy Policy, read by his lawyer; he publishes it himself.
- 17: he names one phone number for Aangan's own property; until then none is shown.
- 22: when the staff begins to work: "9 support hours" for a late ticket (his own switch).

1. (10.2) **Raat ko khabar nahi:** demo, 15 din ki jaanch, samjhaute ka aakhri din jaisi khabar sirf subah 9 se raat 9 ke beech jaati hai. Salah: aise hi rehne do.
2. (10.2) **Visit ki yaad 2 ghante pehle** jaati hai (dono ko). Salah: 2 ghante theek hai; kaho to 1 ghanta ya ek din pehle bhi.
3. (10.2) **Naye ticket ki khabar Super Admin ko** sirf tab, jab support ka koi staff nahi hai; warna sirf staff ko, aur aapko jab ticket late ho ya aage bheja jaaye. Salah: aise hi, warna din bhar message aayenge.
4. (10.3) **Spare companies ki key:** Google reCAPTCHA aur Microsoft translation ki key abhi nahi hai, isliye woh band dikhte hain. Salah: abhi zaroorat nahi; Cloudflare aur Gemini theek chal rahe hain. Google reCAPTCHA ki key launch se pehle (Part 12) bana lenge, taaki museebat me ek tap se badal sako.
5. (10.4) **Alert kab aaye:** 15 minute me ek jagah se 50 login koshish, ya ek member ek ghante me 50 MB (photo chhodkar) khole. Salah: isi se shuru karo; zyada khabar aaye to Limits me number badha dena.
6. (10.4) **Connection band karna:** ek connection kai logon ka ho sakta hai (Jio / Airtel). Salah: pehle sirf 1 din ke liye band karo; button par bhi 1 din hi pehle se chuna hai.
7. (10.5) **Plan ke hisaab se ON / OFF:** abhi "plan" ka matlab free demo ya active hai, asli plan Part 11 me aayenge. Salah: aise hi; Part 11 me har plan yahan apne aap jud jaayega.
8. (10.5) **Customer ko taala:** customer kabhi paisa nahi deta, isliye customer panel me "Locked" nahi diya, sirf Coming soon aur Hidden. Salah: aise hi rehne do.
9. (10.6) **"Close Aangan for a while" me staff bhi band:** kaam ke waqt sirf aap andar ho. Salah: aise hi, kyunki yeh switch tab hai jab kuch bigda ho ya server badal rahe ho.
10. (10.6) **Settings ki file me emergency aur company (email, map) ki setting nahi:** taaki purani file se galti se kuch band na ho. Salah: aise hi.
11. (10.7) **30 din baad apne aap delete nahi hota:** aap "Closed and deleted" me khud dabate ho. Salah: aise hi, taaki galti se kisi ka data na jaaye.
12. (10.7) **Data ki copy member khud download karta hai, email se file nahi jaati:** 7 din tak, login karke. Salah: aise hi, email me private data bhejna surakshit nahi.
13. (10.7) **Builder ke project ke liye "Delete" button nahi:** aap use website se pehle jaise hata sakte ho. Salah: aise hi, kyunki project ke saath customer aur hisaab jude hote hain.
14. (10.8) **Broker ko bataya jaaye ki Aangan zaroorat par dekh sakta hai?** Abhi uski diary par likha hai "Only you can see this". Salah: switch pehli baar chalu karne se pehle Privacy Policy me ek line jodo ("kanooni zaroorat par Aangan ka maalik dekh sakta hai, har baar record hota hai") aur vakil ko padha lo. Terms khud publish nahi kiye.
15. (10.8) **Dekhne ki khabar broker ko nahi jaati:** sirf aapke record me rehti hai. Salah: aise hi, kyunki police ki jaanch me khabar dena galat ho sakta hai.
16. (10.8) **Aangan ki line badalne par purane samjhaute nahi badalte:** jo haan ho chuke unme us din ke shabd rehte hain. Salah: aise hi, yahi saboot hai.
17. (10.9) **Aangan ki property par kaun sa phone number dikhe?** Abhi koi number nahi: log app se poochhte hain aur aap wahin jawab dete ho. Salah: aap Aangan ka ek number tay karo, main jod doonga.
18. (10.9) **"Take back" par chalta samjhauta turant khatam hota hai.** Salah: aise hi, warna broker aisi property bechta rahega jo aapne hata li. Commission ka jhagda ho to record Agreements me hai.
19. (10.9) **Staff bhi Aangan ki property daal sake?** Abhi sirf Super Admin. Salah: abhi aise hi.
20. (10.10) **Review staff bhi padhe?** Abhi sirf aap. Salah: shuru me sirf aap; bahut aane lagein to Team Lead ko haq de denge.
21. (10.10) **Mana shabd ki pehli list** meri banayi hai: casino, betting, satta, lottery, escort (3 bhasha me, 9 shabd). Salah: isse shuru karo, jo gaali ya shabd aap chaho woh khud jodo.
22. (10.10) **Der wala ticket apne aap aapke paas aaye?** Abhi band hai. Salah: jab staff kaam karne lage tab "9 support hours" chuno (ek din baad).
23. (10.10) **Property ke maalik (dukaan nahi) ke liye bhi apne shabd?** Abhi unke liye sirf star aur taiyar shabd. Salah: abhi aise hi, ghar ke maalik ke baare me sabke saamne likhna jhagda la sakta hai.
24. (10.11) **Website par aur kya khud badalna hai?** Abhi har page ke shabd aur Home par nayi property ki ginti. Page ka dhancha (kaun sa card kahan) nahi badalta, kyunki design lock hai. Salah: aise hi rehne do.
25. (10.11) **Shabd badalne par kaaran likhna?** Abhi sirf code maangta hai, kaaran nahi, kyunki purane aur naye shabd khud record me aate hain. Salah: aise hi.
26. (10.12) **Naam badle to purani photo par lage nishaan ka kya?** Abhi purani photo waisi rehti hai, nayi par naya nishaan aata hai. Salah: aise hi, kyunki sab photo dobara banana bhari kaam hai aur naam roz nahi badalta.
27. (10.13) **Featured ek saath kitne?** Abhi Home par kul 6 (property aur project mila kar); zyada hon to har din doosre. Salah: aise hi, taaki Home lamba na ho aur sabko mauka mile.
28. (10.13) **Tyohaar ke offer apne aap aayein?** Abhi heading taiyar hai, par offer aap khud daalte ho. Salah: aise hi, kyunki offer kya hai yeh har saal builder tay karta hai.
29. (10.14) **Data download staff bhi kar sake?** Abhi sirf aap. Salah: sirf aap, kyunki file me sabke naam aur number hote hain.
30. (10.14) **Ek file me kitni line?** Abhi 5,000 tak. Salah: aise hi; zyada ho to mahine-mahine ki file.

## Raat ka kaam: Part 9 Support / Staff panel (plan of 29/12/2026, ONLY the chat that gets his master prompt)

He tested 8.9 and said OK on 29/12/2026: the Vendor panel is locked. He asked for a master prompt like that of Part 8: all phases in one chat, the next only when the one before is complete and green.
Counts from the moment he sends it; before that nothing of Part 9 is built. It starts at once; if his prompt names a time, not before it.
It covers, in this order: **9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11**. No new "haan" and no new chat between them; then stop: Part 10 waits for his test.
What each phase holds: "Part 9 ke phase" in PROGRESS.md. When 9.11 is done, or when stopped by rule 5, CLAUDE.md section 19 and section 14 point 5 count again.

Rules 1 to 6, 13 and 14 of "Raat ka kaam: Part 5 Broker panel" (below) count here word for word, with 9.x for 5.x and "Baad me poochna hai (Staff panel)" for the questions; "Live" = the Hostinger server and
the GitHub check "Website" green (CLAUDE.md section 18), and `tools/main-is-green.sh` green before the next phase starts. Instead of its rules 7 to 12:

7. **Rights first (9.1, V5-24):** a right that is not ticked = the page is not in the menu AND the server refuses it. The rights exist (`STAFF_RIGHTS`, Phase 2.5); 9.1 makes them work, and the scope (own / team / all) with the tickets.
   Tests first: every staff role x every API. What staff may never do (P7 "Jo Support / Staff nahi kar sakta") stays no right at all, so nobody can tick it: Master Control, branding, roles, plans, prices, refund, payment settings,
   permanent delete or block, data export, security settings.
8. **Never for staff, with no right and in no way (server AND database, tests first):** the private data of a broker (diary, private property, his customers), codes, keys, secrets. Also not through "View as user", search, tickets, screenshots of
   our own pages, counts, errors or logs. The land bank and the money of a project of a developer stay closed too (Part 7, rule 7). The document locker opens only with `verify.documents`, ticked in no role at the start, and each look is recorded.
   An agreement: only the record, only with a ticket / complaint about it and after a yes of Super Admin for that one.
9. **What staff see of a member:** phone and email shortened in every list and search. The full number comes only on the page of one member by "Show number" / "Call" / "WhatsApp", and that is written in the change log. Super Admin sees all in full.
10. **Every action of staff** (approve, change, extend, suspend, hide, look as a member) is in the change log with name, time and reason; an action on a member or listing asks for the reason. Two-step login and the 30 minute lock stay as they are.
    "View as user" is only for looking: the server refuses every write, a banner is always to be seen, and it ends by itself after 15 minutes.
11. **No second engine:** approvals, listing edit, reports of a property (3.8), RERA and shop badge, phone change, files, help page, messages of the website, live updates and "To do today" exist and are opened for staff by right.
    Screens he said OK to stay; a new thing of the PDF ("Madad", "Problem batao") is added to them without moving anything else.
12. **One hourly reminder** into the same chat (`CRON_TZ=Asia/Kolkata 41 * * * *`): when a limit or an error stopped the work, it goes on from the files; when a run comes while the work is going on, it changes nothing.
    Delete it when all is done or stopped by rule 5. (Its id: `trig_01QMkVgqiwxidW6hrz3XSbot`, made 29/12/2026.)
15. **Not now:** no WhatsApp, SMS or call company is connected and no mailbox is read. "One inbox" = "Problem batao", the "Contact us" form of the website (it becomes a ticket and still goes by email), and calls, WhatsApp chats and emails that staff write
    down by hand. The news to a member comes in the app and by email; on the phone's screen in Part 10. A Featured request is only handed on, nothing is sold (Part 11). The Finance Manager sees only what exists, no made-up payments.
    No made-up help video: a video shows only when a real link was put in.

Starting values, his with the master prompt (he may change them in it). They stand in ONE place in the code; the page to change them is Part 10 line 21:

| What | Start |
|---|---|
| Support hours | Monday to Saturday, 10:00 AM to 7:00 PM; after that "answer tomorrow morning" |
| Time for the first answer | urgent 2 hours, normal by the same time on the next working day (= 9 support hours; his yes of 30/12/2026, before: 24 support hours) |
| Free days staff may add | at most 7 days, once per member; more only Super Admin |
| Suspend by staff | at most 7 days; longer or for good only Super Admin |
| Verified badge (RERA, shop) | Verification Officer and Team Lead too, not only Super Admin (P7) |
| Closed by itself | 7 days after "Solved", or 7 days without an answer of the member; he can open it again |

Test accounts: Staff "Ready" in Switch panel with one test person for each role: Support Agent, Team Lead, Verification Officer, Finance Manager, Analyst (a second Support Agent, so that "give it to another" can be tried). A test staff member sees
ONLY test members, test tickets and test properties, a real one only real ones: row-level security, tests first. The way in goes only through the Super Admin's own two-step login, as for the other roles. "Add test properties" also brings tickets in every
state, complaints, duplicate properties and members to follow up.

Learned in Part 6 to 8 (technical): start the nightly full run on the branch before the PR is merged; texts used only in panels go into `PANEL_TEXTS` (the pages of the website must stay below 35 KB, 8.9 was just over it);
a new call on a shared page needs an answer in ALL older staging tests that open that page; try layouts with the longest value; no load test against the test server; near the end compare the whole Part with the PDF once more.

### Baad me poochna hai (Staff panel)

**Owner, 30/12/2026: "Ha" to "Kya in 35 sawaalon par meri salah rakhein?": yes to all 35, as advised.** They are decisions now. Most say "keep it so"; three changed something, built the same day:
question 1 (an ordinary ticket: answer by the same time on the next working day; tickets that came before keep their time), question 13 (the Team Lead has "See the screen" from the start), question 24 (Approvals > reported
properties: "All fine", "Take down" and "Approve" tell who reported it, in the app and by email). Question 22: the document locker stays with no role until he ticks it for the Verification Officer. **He tested Part 9 and said OK on 30/12/2026 ("Ok hai meri taraf all done"): the Support / Staff panel (9.1 to 9.11) is locked.**

1. (9.2) "24 hours, counted in support hours" is built word for word: support is open 9 hours a day, so a normal ticket has its first answer after a bit more than two and a half working days at the latest (an urgent one after 2 support hours).
   Advice: make it "by the same time on the next working day" (= 9 support hours). It is one number in the code (`SUPPORT.answer.NORMAL`).
2. (9.2) Whether a ticket is urgent is decided by the staff, not by the member (else everybody ticks "urgent"). Advice: keep it so.
3. (9.2) No help video is shown until a real link is put in (page for it: 9.10). Needed from him: short videos of about 30 seconds, when he has them.
4. (9.3) "One inbox": calls, WhatsApp and emails do not come in by themselves (no company for it, no mailbox is read); staff write them down in a few seconds ("Add ticket"). Advice: keep it so until there are many.
5. (9.3) The support answer in an email says "Aangan support", never the name of the staff member. Advice: keep it so.
6. (9.4) "Send on to the developer": the developer has no login in Aangan. The ticket comes to Super Admin with a button "Copy for the developer" (page, phone, version, error number, never the name or number of the member). Advice: keep it so.
7. (9.4) Staff find a member by the whole phone or whole email, or by a part of the name; a part of a phone or email finds nobody, else a hidden number could be guessed. Advice: keep it so.
8. (9.5) On the page of a member staff see what he asked about, but not what he asked a broker: that is the private business of the broker. The page says "Questions to a broker stay private". Advice: keep it so.
9. (9.5) A property that a broker keeps off the website is nowhere for staff, also not as a number. Advice: keep it so.
10. (9.5) A note or a call that was written down stays for good and nobody changes it, also not who wrote it; the member never sees it. Advice: keep it so.
11. (9.6) Two-step login of a member is reset only by Super Admin, as before; staff send that ticket on. Advice: keep it so, it is the last lock of an account.
12. (9.6) A waiting account with a warning (phone or device used before) or one that was refused is opened only by Super Admin. Advice: keep it so.
13. (9.6) "See the screen" (view as user) is ticked in no staff role at the start: Super Admin ticks it under Staff > Roles for whom he wants. Advice: only the Team Lead.
14. (9.6) While looking, these stay shut also with the right: enquiries, customers, diary, network, deals, agreements, land, money, papers, team, own account page, and a property that a broker keeps off the website. Advice: keep it so.
15. (9.7) What staff put right in a property that is Live is Live at once, without a second check; it is in the change log with the old and the new value, and the member sees "Aangan put it right". Advice: keep it so, else every small correction waits twice.
16. (9.7) A property that staff put in for a broker goes back to him before it is sent: only he says whose it is (that stays private). For a customer or developer staff send it themselves. Advice: keep it so.
17. (9.7) "Change owner" of a property stays with Super Admin; staff make the member the owner only by putting the property in for him. Advice: keep it so.
18. (9.7) "Hide" by Aangan has no end date: it stays hidden until somebody taps "Show again". The member reads the reason and can write to support. Advice: keep it so.
19. (9.8) "Email sahi karna" (P7 "Verification"): staff see how the last login code stands and send a new one, but they do NOT change the email of a member. Who changes the email has the account. The member changes it himself in "Manage account"; who cannot get in any more goes to Super Admin with a ticket. Advice: keep it so.
20. (9.8) Two properties look the same when they have the same photo, or the same member has two of the same kind, or another member has one with the same place, size and price. The computer only shows them, it takes nothing down by itself. Advice: keep it so.
21. (9.8) What a broker keeps off the website is never compared (it is private). So staff do not hear that a broker has the same property in his private list. Advice: keep it so.
22. (9.8) "Document locker" is ticked for no staff role at the start. Who has it says why before each paper, and Super Admin reads it in the change log. Advice: give it only to Verification Officer, when you need it.
23. (9.9) The one a complaint is about is never told who complained, also not in a warning. Who complained reads only that Aangan looked at it and what came out ("put right" / "nothing wrong"), not what happened to the other one. Advice: keep it so.
24. (9.9) Your approved page Approvals > reported properties ("All fine" / "Take down") stays as it is: it closes the complaint too, but the members who reported get no message from there. From the new page "Complaints" they get one. Advice: let that page tell them too (one line of work, needs your yes because the page is approved).
25. (9.9) "Review report" (P7): a vendor or broker who thinks his stars are not fair complains; staff see each star with how many stars that member gave before, but not his name (only you see it). Taken out = not counted, not seen. Advice: keep it so.
26. (9.9) "Members to call": who was called stays off the lists for 7 days, who said "not interested" for good; "Also those called this week" shows all. Advice: keep it so.
27. (9.9) The words for WhatsApp of that list are fixed in 3 languages for now. Advice: enough; you tell us if a sentence should change.
28. (9.10) Who writes the help (Content / Marketing Manager) publishes it at once; nobody else has to say yes. Every change is in the change log with the old and the new words of the question. Advice: keep it so; the right "Help" is given only to people you trust.
29. (9.10) A "known problem" runs 2 hours to 7 days and at most 3 at the same time; its words cannot be changed afterwards (end it, write a new one). Advice: keep it so, so nobody reads two versions.
30. (9.10) The report of the team shows the names of the staff to the Team Lead, the Analyst and you; a Support Agent sees only his own numbers. Advice: keep it so.
31. (9.10) The time to the first answer in the report is the real time, nights and Sundays included; "late" counts only support hours, like the promise. Advice: keep it so.
32. (9.10) Needed from you when you have them: short videos (YouTube link). Until then "Only with a video" is empty; no made-up video was put in.
33. (9.11) On your own "To do today" stand only the tickets that need you: sent on to you, the ones you have yourself, and those nobody took before their promised time; complaints only when they were sent on to you. As long as no staff member has the right, all of them stand there. Advice: keep it so, else the work of the team fills your list.
34. (9.11) An agreement in a dispute (V4-6): staff ask in the ticket, you say yes or no for this one, and staff read it only until that ticket is closed. No phone, email or address stands in it, and a property that a broker keeps off the website stays hidden there too. Advice: keep it so.
35. (9.11) "Work of the team" shows the Team Lead how many open tickets each one has, how many are late and how many were solved today. A Support Agent does not see it. Advice: keep it so.

### Part 9, technical (written by the chat that builds it)

- 9.1: Staff work in the database under their own rights (`app_staff_may`), no longer as "the system": a right that is taken away closes the data at once, also when a page of ours had a mistake. Which columns staff may change in a table is fixed by triggers (`staff_columns`, `users_staff_guard`).
- 9.1: The test `staff-rights.e2e.spec.ts` walks over EVERY route of the API with every staff role: a new route is open for staff only when it is written in the reviewed list there, with its right. The same for tables. A new right that opens a "never" of P7 fails there.
- 9.1: Test staff see only test members, real staff only real ones: the wall `*_test_apart` counts for staff in both directions.
- 9.1: "Show number" is a call that writes in the change log and gives the number only in its answer, so it is never in a list, not even hidden.
- 9.1: A test staff member confirms his work with the authenticator of the Super Admin who opened the panel: the way in stays his own two-step login.
- 9.1: Verification Officer and Team Lead got `verify.rera` and `verify.vendor` in the standard rights; a role he changed himself keeps his ticks (the migration only adds the two to Team Lead).
- 9.1: Home of staff is a list of the pages of the role with what waits; the real dashboard is 9.11 (owner rule 22/12/2026).
- 9.2: Tickets are their own tables (`tickets`, `ticket_messages`, `ticket_files`); the words are encrypted like enquiries; a member sees only his own (row-level security), never the notes of the team, never the name of the staff member ("Aangan support").
- 9.2: Help opens as a card over the page, so nothing that is being written gets lost. It is not in the side menu (the button is on every screen) and nothing on an approved screen was moved: computer = header, phone = end of the title row, Home on a phone = beside the role in the greeting card.
- 9.2: The app never takes a screenshot by itself. From a page with private data (diary, customers, deals, land, locker, partners, agreements, reports, money of a project) only the NAME of the page goes along and no picture can be added there.
- 9.2: An answer of the server that failed (500) has an error number; the next report within 15 minutes carries it by itself. A crash of a page has a number too, also without the server.
- 9.2: The form "Contact us" of the website becomes a ticket as well, and still goes by email.
- 9.2: The limits per day (10 tickets, 40 answers, 20 pictures) are for each member, not for each connection.
- 9.2: Two accounts of one person merged: the tickets go along to the account that stays.
- 9.2: Support hours, times and limits stand in ONE place (`SUPPORT` in packages/validation); the page to change them is Part 10 line 21.
- 9.2: The list "To do" of Super Admin asked the database the same expensive question twice; now once (its speed check was just over the limit after 9.1).
- 9.3: Who sees which ticket is decided by the database (row-level security, `app_ticket_scope()`): scope "Own" = the free ones and his own, "All" = every one; without the right none. Test staff see only test tickets.
- 9.3: What staff may change on a ticket stands in the database guard: about, how urgent, status, who has it, times. Never whose ticket it is, its number or what was said; nothing said can be edited or deleted.
- 9.3: Whoever answers a free ticket has it from then on. Only a lead (right "Give out tickets") or Super Admin gives it to somebody else; everybody may take a free one and give his own back.
- 9.3: First answer: the clock counts only support hours. A call that was written down counts as answered, a WhatsApp message or email not yet.
- 9.3: A ticket waiting for the member or solved closes by itself 7 days later (looked at every 10 minutes); one word of the member opens it again.
- 9.3: Ready replies are rows of a table (12 to start with, 3 languages); the page to change them comes with the help articles (9.10).
- 9.3: A full number is only in the answer of "Show number"; who asked stands in the change log. That answer is not kept for a repeated request.
- 9.3: "Add test properties" brings 10 test tickets, one of every state, also late and from somebody without an account.
- 9.4: A duplicate is not copied: its words stay where they are and are shown in the ticket that goes on (`tickets.merged_into_id`); the old address and the old number open the one that goes on.
- 9.4: The database lets only two tickets of the same person go together, never apart again, and what stands in a duplicate does not change any more.
- 9.4: A ticket that is sent on stays with who has it (`escalated_to`); the member is never told. Solved or closed ends it by itself.
- 9.4: Who gets a ticket gets its duplicates too (trigger), so an agent sees the whole talk.
- 9.4: Search for staff finds an email only in full: they see it shortened, and a search by its start would let them guess it.
- 9.5: Own routes (`care/members`) and own screens: the pages and answers of Super Admin stay as they are, with everything in full.
- 9.5: What staff may see is decided in the database: a policy only for properties that were sent and are on the website, and small functions that give single facts (badge, number of devices, enquiries without those to brokers). No session, no device name, no enquiry row is open to staff.
- 9.5: Notes and calls (`member_talks`) have only "read" and "add" in the database, the words are encrypted, the change log says that there was one, never what it says.
- 9.5: The day to call again is kept already; the list "whom do I call today" comes with the follow-up of 9.9.
- 9.6: The staff role has no right to change an account in the database. Each step is one function there that checks the right, the test / real wall and the limits (7 days, once, only what staff suspended) itself.
- 9.6: A look (`member_looks`) is tied to the own login of the staff member and to a second cookie; it is no session of the member, so he is not logged out, no device is added and his "last used" does not change.
- 9.6: While looking the server answers only the reads that are marked `ForALook` (a reviewed list in `care-help.e2e.spec.ts`), every write is refused, the database transaction is read-only, and a restrictive policy empties every private table. A new private table of a later Part needs that policy too (`app_looking()`).
- 9.6: Free days that a member got on an account that was put together with another one count for the account that stays.
- 9.6: Super Admin's own "View as user" is Part 10 (line 16); the same engine carries it.
- 9.7: Staff work as themselves in the database, never as the member: which columns a staff role may change in a property is checked by a trigger (`listings_staff_guard`), so also a fault in the API cannot change more.
- 9.7: "Hidden by Aangan" is `held_at` + `held_reason`, no new value of `status`; `owner_away` follows it, the mark every public list, page and enquiry asks for already.
- 9.7: The approved fingerprint (`listing_look`) counts the papers too, also for staff who cannot see them (security definer). What staff put right while it is Live becomes the approved version.
- 9.7: A correction is refused only for an answer that is missing NOW and was there before: an old property that lacks a newer question can still be put right.
- 9.7: The ready reasons are kept as text; the member reads them in his own language (`refusalIn`), what was written by hand stays as it is.
- 9.7: Learned: never name `listings` (a table with many policies) inside a policy of another table once more. Every copy is planned again for every member, and lists got 1.5 seconds slow in the speed test. One security definer function (`app_staff_sees_listing`) instead.
- 9.8: The speed test of the Super Admin dashboard was red on main after 9.7 (260 to 287 ms, limit 250). The limit stays. Why: the rules for staff ask "which rights?" in every question, also for others, and planning the big "To do" question took longer than answering it. Now `app_staff_may` / `app_is_test` keep their plan (plpgsql, no staff = answered at once), big dashboard questions keep theirs per connection (`KEEP_PLAN`; PgBouncer in Part 12 needs `max_prepared_statements`), and the members are joined once. About a quarter faster.
- 9.8: Learned: before a phase is sent, run ALL API tests one after the other in ONE database (as GitHub does), not only split over four: a test may not count on being alone (work lists of 40 at a time, a list of more than one page).
- 9.7: Super Admin gets the same steps with "Master control" (Part 10 line 16); until then he has only "Show again" on top of his approved page.
- 9.8: A photo is compared by a fingerprint of 64 bits of its small picture (difference hash, `files/photo-look.ts`); two are the same when at most a few bits differ. The hints (dark, blurred, small) come from the same small picture. No outside service.
- 9.8: The comparison runs in the server every minute (`ListingDoublesService`), 40 at a time, and only writes pairs down (`listing_doubles`). A pair that was decided never comes back; a new photo or a changed fact makes the property new for the comparison (trigger).
- 9.8: "Put together" is one function in the database (`app_join_listings`): only two of the same member and purpose, and never when an agreement hangs on the one that goes.
- 9.8: The state of a login code comes from the kept hashes: when it went out, whether it was used, why no new one can go. The code itself is nowhere to be seen.
- 9.8: The list of projects with papers is a definer function (`locker_shelves`) that gives name, company, city and state, never land bank or money. The link to a paper is made only after the reason is in the change log.
- 9.9: One table `complaints` for every kind. "Report this listing" (Phase 3.8) writes into it by a trigger, and what is decided there or on the page Approvals closes both; more reports about one property hang on the first one (`with_id`).
- 9.9: What staff do about a complaint runs in definer functions (`app_complaint_hide`, `_tell`, `_rating_out`), each only for an open complaint that this staff member may decide; the suspension is the one of Phase 9.6 with its 7 days.
- 9.9: A member may only complain about somebody he wrote with, called or made an agreement with (`app_known_people`), else he says it in words: so nobody can find out by it who has an account.
- 9.9: A ticket with an open complaint is not in the inbox and not in its numbers; it comes back when the complaint is decided. By its number it is always found.
- 9.9: The follow-up lists are one function (`app_follow_up`) that fills itself from the state of the account and the last call; nothing is stored twice.
- 9.10: Help articles and ready replies are the tables of Phase 9.2 / 9.3; staff with `content.help` may now write them (row-level security). Nothing is ever deleted, only hidden. What a test person writes is marked as a test and stays among tests.
- 9.10: `problem_notices`: the words never change, it only ends earlier (trigger). The member gets the running ones with `GET /auth/session`, so no page asks one more question; a live event `notices` tells every open screen, which asks again after a random moment within 10 seconds.
- 9.10: The reports are definer functions that give only numbers and names of staff, never a member or a word of a ticket; without the right for the team a person gets only his own line.
- 9.10: Super Admin may open both pages too (`/app/settings/help`, `/app/reports`), without a line in his menu: his own pages for this come with Part 10 (lines 2 and 21).
- 9.10: "Add test properties" now takes about 4 seconds (25 kinds of test data one after the other, each in its own short transaction); its tests wait up to 20 seconds.
- 9.10: CodeQL found an email pattern in `translation/markup.ts` that got slow with a very long line of "+"; the part before the @ now ends at 64 signs. The text comes only from Super Admin and staff.
- 9.11: `GET staff/today` answers everything on Home in one question, only for the rights of the person; `GET staff/numbers` (9.1) is gone with it.
- 9.11: `agreement_asks` + the definer function `app_agreement_for_staff`: the tables of the agreements stay shut for staff; the function gives the record only after the yes, only while the ticket is not closed, only to who has the ticket. `property` is empty for a NEED, for a property off the website and for a project that is not Live. Each look is in the change log. Found missing in the last comparison with the PDF (line 29 was only half built until now).
- 9.11: Super Admin and test accounts: `tickets` and `complaints` take `test=1` like the other lists. He can answer what test staff sent on; a ticket of a test account never becomes his (the database refuses it).
- 9.11: Tests that were red on slow computers of GitHub and why: a test that compared every property other tests had left (now those are marked as done before it starts), two resizes in one picture (the test waits for each), a link name that fitted two pages.
- 9.11: The website check was red once after the merge (71879e1): the sample data of the dashboard test had no numbers for the new kinds "ticket" and "complaint". The website itself was right. The local run had shown it, but only as one more in a long list of known local reds (no captcha key there): from now on the whole list of reds is compared with the one of the phase before, by name.
- 30/12/2026: Both ways to decide about a report (page of the property, page "Complaints") take the same lock first, so in the same moment one of them decides and the member gets one answer. The words come from the same function of the database (`app_complaint_tell`), which now also lets staff with "Approve" or "Check" answer the reports of a property, nothing else. `TicketNewsModule` stands alone, because properties and tickets both need it.
- 30/12/2026: Super Admin answering for a test account no longer gets that test ticket as his own (test and real never meet).

## Raat ka kaam: Part 8 Vendor panel (plan of 28/12/2026, ONLY the chat that gets his master prompt)

He tested everything built so far (7.10 and 7.11 included) and said OK on 28/12/2026: locked. He asked for a master prompt like that of the panels before: all phases in one chat, one after the other, the next only
when the one before is complete and green. Counts from the moment he sends it; before that nothing of Part 8 is built. Work starts at 02:41 AM India time on 29/12/2026, not before (his credits come back at 02:40).
It covers, in this order: **8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8**. No new "haan" and no new chat between them; then stop: Part 9 waits for his test.
What each phase holds: "Part 8 ke phase" in PROGRESS.md. When 8.8 is done, or when stopped by rule 5, CLAUDE.md section 19 and section 14 point 5 count again.

Rules 1 to 6, 11, 13 and 14 of "Raat ka kaam: Part 5 Broker panel" (below) count here word for word, with 8.x for 5.x and "Baad me poochna hai (Vendor panel)" for the questions; "Live" = the Hostinger server and
the GitHub check "Website" green (CLAUDE.md section 18), and `tools/main-is-green.sh` green before the next phase starts. Instead of its rules 7 to 10 and 12:

7. **Reuse, not a second engine:** the public page, photo and areas of a business (5.1, 6.1), files (3.3), enquiries (3.7), Call / WhatsApp, map (3.5b), agreements (kind `WORK`, 6.8), plan page (6.9). Categories come from
   Super Admin's list, which exists. Screens he said OK to change only where the PDF puts something of the vendor on them (Directory, page of a property).
8. **Private:** the enquiries of a vendor (name, number, words of the customer) belong only to that vendor and that customer, checked in the server AND in the database (row-level security), tests first. The website shows
   of a vendor only what he wrote for his public page. Photos lose their GPS; videos and photos follow the file rules that exist.
9. **Rating and Verified:** a review only by a customer who really asked this vendor on Aangan, one per customer and vendor, never by himself or a test account for a real one (the database decides). Verified is given
   only by Super Admin, with the change log. No made-up stars or numbers: none yet = say so.
10. **Money and paid places:** nothing is sold now. Paid listing, Featured and buying a plan are Part 11: no dead button, no fake "Featured". "Najdiki service" = same city and area, in fair turn. The line "Aangan zimmedar
    nahi" (V4-7) on the enquiry of a vendor and the Home Setup Package. In demo (V3-11): own profile and enquiries fully open, Featured and "higher up in najdiki service" only a glimpse.
12. **Reminder:** ONE hourly scheduled task into the same chat at minute 41 from 02:41 AM on (`CRON_TZ=Asia/Kolkata 41 2-23 * * *`): it starts the work and, when a usage limit or an error stopped it, goes on from the files.
    When a run comes while the work is going on, it changes nothing. Delete it when all is done or stopped by rule 5.

Test accounts: Vendor "Ready" in Switch panel with at least 3 test vendors of different categories (the 2 of 6.8 stay) and one in demo; "Add test properties" brings shops with rates, old work, enquiries, reviews and work
requests in every state.
Learned in Part 6 and 7 (technical): the lists at the end of "Raat ka kaam: Part 7" and its technical notes; also (7.11) try layouts with the longest value, a time like "23/12/2026, 10:48 PM".

### Baad me poochna hai (Vendor panel)

**Owner, 29/12/2026: "Part 8 OK, salah manzoor": yes to all 5, as advised, and the Vendor panel (8.1 to 8.8) is locked.** They are decisions now.

- Point 1: stays as built (8.5).
- Point 2: broker, builder and developer may ask the shop of a vendor directly, the same way as a customer (words, human check, number, Call / WhatsApp). **Phase 8.9: he said "Haan, 8.9 shuru karo"; built and tested, his OK 29/12/2026: locked.** A review only from who asked the shop stays the rule; nobody asks his own shop.
- Point 3: own words in a review come in Part 10, together with the page that checks reviews (Part 10 line 3).
- Point 4: name, address and one phone call are enough for the Verified badge.
- Point 5: shops in their free days stay in "Services near this property"; Part 11 may put shops with a plan higher.

1. Question 8 of the Developer panel (work for a vendor, and "all brokers at once", for a developer too): his master prompt has the line "haan" for it, as advised. If he took that line out: do not build it, ask again.
2. (8.3) Abhi sirf customer hi vendor se poochh sakta hai. Kya broker, builder aur developer bhi dukaan se seedha poochh sakein? Salah: haan, unhe bhi painter ya interior wale ki zaroorat padti hai (builder project ka kaam alag se de sakta hai).
3. (8.4) Review me customer abhi star aur ready shabd (jaise "Good work", "On time") deta hai, apne shabd nahi likh sakta. Kya khud likhne ka box chahiye? Salah: haan, par Part 10 ke saath, jab review jaanchne (moderation) ka page banega; tab tak koi galat baat website par nahi ja sakti.
4. (8.4) Verified badge ke liye dukaan me kya dekhna zaroori hai? Abhi: naam, pata aur phone ka ek call. Salah: itna kaafi hai; chaho to baad me GST ya dukaan licence ki photo bhi maang sakte hain.
5. (8.6) "Najdiki service" me abhi free din (demo) wali dukaan bhi sabki tarah baari-baari se dikhti hai. Kya sirf plan lene wali dukaan dikhe? Salah: abhi sab dikhein, taaki dukaanein judein; Part 11 me plan wali dukaan upar aa sakti hai.

### Part 8, technical (decided by Claude Code)

- 8.1: `vendor_shops` (one per vendor, row-level security, marked test by the database), `vendor_categories`, `vendor_areas`. Public when it has a name and one kind of work that Super Admin did not hide.
- 8.1: Hours are minutes after midnight (steps of 30), both or none; a shop open past midnight is not possible yet (nobody asked). "Open now" is counted in India's time, in the browser.
- 8.1: No area chosen = the whole city. The filter by city compares the typed city of the account with the three names in the list, as for brokers.
- 8.1: The number of the vendor is not on the public page before Phase 8.3 (Call / WhatsApp).
- 8.2: `vendor_services` and `vendor_files`, both seen only by who may see the shop itself (row-level security through `vendor_shops`). The list of services is paged in the panel; the public page gets all of them at once (at most 50 lines and 33 files, two questions to the database).
- 8.2: Files use the keeper of Phase 3.3 (location taken out, virus scan, signed links); photos of services and old work leave the storage when "Undo" is over. 100 files a day for one shop.
- 8.2: A rate belongs to one unit (`RATE_UNITS` in the shared schema); both or none, also checked by the database.
- 8.2: Two accounts of one vendor made one: services and old work of the other one come along.
- 8.2: The side menu shows a price tag for Services, because its gear was the same as the one of Settings; the bar at the bottom keeps its locked icons.
- 8.3: The enquiries of Phase 3.7 got a third kind (property, project, shop) instead of a second engine: same daily limit, same captcha, same states, note and automatic answer. A shop has no visit (the database refuses it).
- 8.3: One enquiry per customer and shop. The words of the customer are sealed like a phone number and can never be changed; only that customer, that vendor and Super Admin can open them (row-level security and the service, both tested).
- 8.3: The place of a shop is public, because a shop wants to be found; that of a property stays hidden as before.
- 8.3: The page of a shop is one component for the website and the panel (`components/vendor/ShopLook.tsx`), the map one component for projects and shops (`PlaceMap`).
- 8.4: Stars use the table of Phase 3.8 (`ratings`): one per customer and vendor, only after an enquiry between the two, test and real apart; all decided by the database. A shop has its own ready words (`ratingPoints(stars, true)`).
- 8.4: Average, bars and words of a shop are sent only from 3 ratings on (`FEWEST_RATINGS`), also to the vendor himself: with one or two he would know who it was. The lists ask for the stars of all shops with one question.
- 8.4: The badge goes the way of the RERA badge (`rera_numbers.kind` = RERA / SHOP, `ReraService`) instead of a second engine. What is checked is "name, address" as it stood then; the database refuses the badge from anybody but Super Admin and takes it away when name or address change.
- 8.4: One shop, one badge: the same name and address in another account is marked for Super Admin and gets no second badge (V5-21, business identity).
- 8.4: Only Super Admin, not staff: P7 gives "Vendor ka verified badge" to staff, that comes with their panel (Part 9).
- 8.4: Shops of test accounts wait in a list of their own (button "Test accounts"), so the number at Settings and on Home counts only real ones.
- 8.5: A developer uses the same routes, terms and rules as a builder; the database rule `agreements_guard` now allows PROJECT and WORK from BUILDER or DEVELOPER (migration `20270127000000_developer_vendor`). In a demo "all brokers" stays closed for him too (V3-11).
- 8.5: Of a vendor the list shows only what everybody can read on the website (`PUBLIC_SHOP`), never his number or address; a vendor without a page stands there with name and city as before.
- 8.6: Near a property: the server reads its city, area and kind and looks for shops with `inTurn` (rank inside each kind by `md5(shop, day, property)`), so every kind has its turn first and no shop is always on top. A shop that chose no area of that city works in all of it. A sold property shows nothing.
- 8.6: Kinds: buildings = interior, electric, painter, paint, furniture; plot / land = architect, surveyor; farm also farming supplies. Fixed ids of the first list (migration `lists`); a kind that Super Admin hid is left out.
- 8.6: The Home Setup Package has no table of its own: what is chosen stays in the tab (`setup-picks.ts`), asking makes one normal enquiry per shop (`POST enquiries/home-setup`), all or none, each counted in the daily limit; one asked before is not made again.
- 8.6: No price of a package is shown: the PDF names none and Aangan does not sell it.
- 8.7: The plan page is the one of broker / builder / developer (`BusinessPlan` in `MyPlan.tsx`) with own words (`vendorPlan`). The line about paid places has a lock for everybody until Part 11, also for an active vendor: nothing is promised that is not there.
- 8.7: Free days over: `OPEN_VENDOR` hides the shop in every list by the clock, no job is needed; `mayAdd` refuses every change and the enquiries. A vendor can still read his own shop data over the API; the panel shows only the plan screen.
- 8.8: `GET /vendor/dashboard` (`vendor/board.service.ts`), one answer for the whole screen; the same enquiries and agreements services as the pages, so a number is always equal to its page. Nothing about paid places on it (Part 11).
- 8.8: The query of "To do today" is worked out once (`MATERIALIZED`): with 300 new members at once PostgreSQL did it again for every member (1.4 s, now far below the 200 ms budget). Found by the speed test, which now has 300 customers and enquiries.
- 8.8: End of Part 8, small load test: on a local production build, not on the test server, because that server also carries the product of his friend with real customers. `tools/load-test.mjs http://localhost:3000 600 15 site` (now also Directory > Vendors and the package): 600 answers, all 200, none blocked, 95% within 0.14 s.
- 8.8: End of Part 8, compared with the PDF: P6 all lines except "Paid listing aur featured promotion" and buying a plan (Part 11); seminars / events (Part 10); V3-11, V4-2, V4-6, V4-7, V5-21, V5-22 done; nothing outside the PDF was built.
- 8.9: No new engine and no migration: the enquiries of 8.3, opened for BROKER, BUILDER and DEVELOPER in the API (`SHOP_ASKERS`). The database already said to whom an enquiry goes, that nobody asks himself and that test and real never meet; tests now prove it for each role.
- 8.9: Of a builder's company only the owner asks a shop, as with agreements (`RolesGuard`: a route opens for the team only when it says so). A vendor asks no other shop: the owner named broker, builder and developer.
- 8.9: About a project still only a customer asks, the Home Setup Package stays with the customer.
- 8.9: Broker and builder have no "I asked" side in "Enquiries", so the shops stand on a page of their own (`/app/enquiries/asked`), reached by one line that is there only once a shop was asked: their approved screens stay as they were until then.
- 8.9: The speed check stopped the first try: the list of properties became 35 KB, the limit is below 35. The limit stays; the new texts and those of `claims` are now loaded only in the panels (`PANEL_TEXTS`).

## Raat ka kaam: Part 7 Developer panel (plan of 27/12/2026, ONLY the chat that gets his master prompt)

He asked for a master prompt like that of the Builder panel: all phases in one chat, one after the other. Counts from the moment he sends it; before that nothing of Part 7 is built.
It covers, in this order: **7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9**. No new "haan" and no new chat between them; then stop: Part 8 waits for his test.
What each phase holds: "Part 7 ke phase" in PROGRESS.md. When 7.9 is done, or when stopped by rule 5, CLAUDE.md section 19 and section 14 point 5 count again.

Rules 1 to 6 and 11 to 14 of "Raat ka kaam: Part 5 Broker panel" (below) count here word for word, with 7.x for 5.x and "Baad me poochna hai (Developer panel)" for the questions. Instead of its rules 7 to 10:

7. **What is private to the developer (7.2, 7.5):** the land bank (survey number, exact place, papers, permission) and the money of a project belong to one company. Nobody else gets them: no other developer,
   builder, broker, customer, vendor or staff; not in lists, search, counts, errors, logs or the website. The check is in the server AND in the database (row-level security). Tests first. Super Admin sees them (CLAUDE.md section 5).
8. **Projects and plots (7.3, 7.4):** the engine of Part 6 (company, projects, files, units, approval, customers) is used and widened, not built a second time; what the builder has and he said OK to stays as it is.
   A project looks the same everywhere, from the shared component. A plot is booked or sold only once, also when two do it in the same second: the database decides, with a test.
   The team (Owner / Manager / Sales) stands in the PDF only for the builder: a developer has one account.
   RERA number of its own and the pin on the map: for every project, of a builder too, filled in when wanted; an old project without them stays Live and is not checked again for that.
9. **Document locker (7.6), the most careful part:** encrypted, the file store never open to the public, a signed link that ends after minutes, each look written down (who, when, which paper). A paper opens only for
   somebody whom Super Admin has verified for it, and never by itself. Safest way until he says otherwise: a person asks, the developer says yes, Super Admin verifies, then it opens for a fixed time; each of the two can take it
   back at once. The website and the summary PDF may say "7/12 is there", never show the paper. Tests first: everybody else gets nothing, also with a copied link.
10. **Investor and land owner (7.7, 7.8):** Aangan only brings the two together: the line "Aangan zimmedar nahi" (V4-7) on the project, the PDF, the enquiry and the partnership page. The summary PDF holds only what the website
   shows and what the developer ticked himself; no sum of his own accounts, no survey number unless ticked, never a promise of profit in our words. Name and number of an investor or a land owner go only to that developer.
   "Mere samjhaute": the one engine that exists; V4-2 names no new kind for a developer, so none is invented (a question for him, advice first).

Test accounts: Developer "Ready" in Switch panel with at least 2 companies and one developer in demo; test customers who ask as investor and as land owner, one of them verified for the locker and one not; "Add test
properties" brings land, projects in every state, plots, papers (made up, marked as test) and enquiries, so that he can try each one with a tap.
In demo a developer has all his own tools open (V3-11: own tools open, data of others only a glimpse).

Learned in Part 6 (technical): start the nightly full run on the branch before the PR is merged; a new call that Home or a shared page makes for a role needs an answer in ALL older staging tests that open that page;
QA steps only with button names that exist in the language file and that were tried; test companies and test projects never open on the website without a login; near the end compare the whole Part with the PDF once more
(in Part 6 that found one missing thing).

### Technical notes (Part 7)

- The hourly reminder of this job is the scheduled task "Developer panel: har ghante aage badho" (trig_013tFroW9xhx9CuRf41vwciG); deleted on 27/12/2026, when all nine phases were done.
- 7.1: A developer uses the company of Part 6 (`companies`, `/builder/company`); only the rule in the database who may own one was widened. The public card says whose it is (`role`). No team: every `@Team` route stays for builders.
- 7.1: The local database tests run on fresh copies of a migrated template, two shards per database: a second run on a used database gives false failures.
- 7.2: Table `lands`: all that he writes is one encrypted piece, plus keyed hashes to find it. Row-level security gives it only to the owner of the company and to Super Admin for reading; also the server's own system actor gets nothing (the final delete is the SQL function `diary_sweep`).
- 7.2: The day of a paper is typed (DD/MM/YYYY, the lines come by themselves): the calendar of Aangan starts in 2026, an NA order can be many years old.
- 7.3: Projects of a developer use the engine of Part 6 (`projects`, `project_files`, units, leads); new is `projects.type` (null = a builder's), `rera`, `lat` / `lng` and the file kind MASTER. The database takes a type only for the company of a developer.
- 7.3: RERA number and pin of a Live project are added by a small call of their own (once, only when empty): everything else still goes through Edit and a new check.
- 7.4: Plots are the units of Part 6 (`project_units`); the map is drawn from their names (row = the letters, then the numbers), so nothing new is stored. The public answer has only name, size and status of a plot.
- 7.4: The website list `/projects` (Part 4 line 14) shows the Live projects of developers, filter by type, 20 a page.
- 7.5: Progress is said again and again, never changed: each time is a new line, so "Before" can be shown. No free words in it: it goes up at once, without a check of Aangan.
- 7.5: The money of a project is one encrypted piece per entry; the sums are made in the server for the one who may see them.
- 7.6: Locker files are encrypted before they reach the storage, opened only through the API (`locker/open/:id`, signed, 5 minutes, only in the login it was made for), and never have a public address.
- 7.6: The database itself (row-level security, `locker_is_open`) gives a paper to nobody without an open door; a step out of order (asked, agreed, open) is refused by a trigger, whoever writes.
- 7.7: One table for both kinds (`partner_asks`), words encrypted; the database lets only who asked, that developer and Super Admin read a row, and nobody changes what was asked.
- 7.7: The summary is made in the browser of the developer from the public page of his project; nothing of it is kept, and it has no way to his money or the locker.
- 7.8: One engine: the listing, search, requirement and enquiry of a customer are opened for the role DEVELOPER; the server itself allows only land forms and only SELL, also for a direct address.
- 7.8: "My agreements" is the page of the one agreement engine. V4-2 names no kind for a developer, so no button starts one.
- 7.9: Home and Reports of a developer have their own two addresses (`developer/dashboard`, `developer/reports`) on top of the counting of Part 6; those of a builder stay closed for him.
- 7.9: "Of ... planned" on Home stands only when every project with money has a plan; else the two sums would not belong together. The report starts with the year of the oldest entry, the land is often paid years before.
- 7.9: Final check of Part 7 against the PDF (P3, V3-11, V4-6, V4-7, V5-24) and the 14 rules of the plan: all 17 lines are built. Nothing outside the PDF was added.
- 7.9: End of Part 7, small load test on staging (27/12/2026, `tools/load-test.mjs ... 600 15 site`): 600 answers, all 200, none blocked, half within 0.8 s, 95% within 2.1 s on the free test server.
- 7.9: Staging check of 7.7: 1 of 346 failed at first ("google" was "fail"): Google did not answer once at the start of the new version; the server asked again after 5 minutes, ok, and the test passed when it ran again.

### Baad me poochna hai (Developer panel)

**Owner, 27/12/2026: yes to all 7, as advised ("Salah sab theek hai").** They are decisions now. The same day he tested all nine phases (7.1 to 7.9): OK. The developer panel is locked.
- Point 7: a developer may give his project or his land to a broker by an agreement, as its own small phase, the same agreement as the builder has. **Phase 7.10, before Part 8 (his yes of 27/12/2026), in a new chat.** Built 28/12/2026:
  - His project = the same agreement as the builder's (kind PROJECT, Phase 6.6), with the customers a broker brings and the record of the commission, because both hang on that agreement.
  - His land for sale = the agreement an owner has with a broker (kind OWNER_BROKER, Phase 3.8): one broker at a time; while it is active new enquiries go to that broker. No second engine.
  - Free trial (V3-11): 3 names of brokers and at most 2 brokers, projects and land counted together; the server and the database both check it.
  - The paper says itself that a developer gave it (`developer` in what is written down), so both sides and the record of Super Admin say "Developer", also years later.
  - Not built, because he asked only for the agreement: offering to all brokers at once (6.7) and giving work to a vendor (6.8). Question 8 below.
- Points 3 and 4 (plots on the picture of the master plan, photos of the work): not now, later only if developers ask for it and he says yes.

1. (7.1) Directory me developer "Builders" tab me hi dikhte hain, naam ke neeche "Developer" likha hai. Salah: aisa hi rakhein; bahut developer aa jaayein tab alag tab.
2. (7.3) RERA number of a project: it is shown as the company wrote it, without "Verified" (only the number of the company is verified). Advice: keep it so; Super Admin sees the number when he approves the project.
3. (7.4) Place the plots with the finger on the picture of the master plan? Today the map shows them in rows (A-1, A-2 ...), which works on every phone without any drawing. Advice: keep the rows now, the picture later if developers ask for it.
4. (7.5) Photos of the work beside the progress? Advice: later. Every photo that goes on the website would need Aangan's check first.
5. (7.6) A paper stays open for 7 days, a link works for 5 minutes. Advice: keep both.
6. (7.7) Who invests sees only the form, no "expected profit" anywhere. Advice: keep it so, else Aangan would seem to promise it.
7. (7.8) Agreements of a developer: the PDF names no agreement that he can make, so "My agreements" is there and empty. Should he be able to give his project or his land to a broker, like a builder does? Advice: yes, later as its own small phase, the same agreement as the builder has.
8. (7.10, 28/12/2026) Developer ka project "sab brokers ke liye ek saath" kholna (builder me hai) aur vendor ko kaam dena: developer ko bhi chahiye? Salah: haan, Vendor panel (Part 8) ke saath.

## Raat ka kaam: Part 6 Builder panel (plan of 26/12/2026, ONLY the chat that gets his master prompt)

He wants it like the Broker panel: all phases in one chat, one after the other. Counts from the moment he sends the master prompt; before that nothing of Part 6 is built.
It covers, in this order: **6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9**. No new "haan" and no new chat between them; then stop: Part 7 waits for his test.
What each phase holds: "Part 6 ke phase" in PROGRESS.md. When 6.9 is done, or when stopped by rule 5, CLAUDE.md section 19 and section 14 point 5 count again.

Rules 1 to 6 and 11 to 14 of "Raat ka kaam: Part 5 Broker panel" (below) count here word for word, with 6.x for 5.x and "Baad me poochna hai (Builder panel)" for the questions. Instead of its rules 7 to 10:

7. **Company and team (6.4):** everything belongs to one company; another company, broker, customer or vendor never gets its leads, customers, team or sums. Sales sees only the leads given to him,
   Manager projects and team, Owner all. The check is in the server AND in the database (row-level security). A member taken out of the team loses access at once; his work stays with the company.
8. **Units (6.3):** one unit is booked or sold only once, also when two do it in the same second: the database decides, with a test. Price and payment plan are only information, with the line
   "Aangan zimmedar nahi" (V4-7); Aangan never takes that money.
9. **Agreements (6.6, 6.7, 6.8):** the one engine of 3.9 / 5.6 with new kinds, no second engine. Nothing is shared before both accepted; ended = access gone at once; records are never edited or deleted.
   The customer of a broker stays hidden from the builder until the broker gives him; first to register a customer has him (V3-9). Commission is only a record.
10. **What waits for other Parts:** buying a plan and paying for promotion (Part 11), the vendor's own panel and directory (Part 8; until then the agreement is tried with test vendors, who get only
    "My agreements"), phone notifications (Part 10). Say so on the screen in plain words, never a dead button. A builder in demo sees only the glimpse of the brokers and shares with 1 or 2 (V3-11): the server decides.

Test accounts: Builder "Ready" in Switch panel with at least 2 companies (one with Owner, Manager and Sales), one builder in demo and 2 test vendors, beside the test brokers and customers that exist.
A project looks the same everywhere (website, broker, builder), from one shared component, as a property does.

### Technical notes (Part 6)

- The hourly reminder of this job is the scheduled task "Aangan Part 6: aage badho" (trig_01RycczmDsxHsPQsaCwmUPXg); deleted on 27/12/2026, when all nine phases were done.
- 6.1: A company (`companies`) has one owner account; everything of the Part hangs on the company and the database checks it (`app_company_id()`, `app_company_role()`), so the team of 6.4 only has to change those two functions.
- 6.1: Public address of a company = a hash of its id, like the brokers; the page is built from a white list of fields.
- 6.1: Chhota sudhar in the tests: the test payments use the Indian day, so they pass between 18:30 and 24:00 UTC too.
- 6.2: Projects and their files are tables of their own (`projects`, `project_files`), owned by the company; the card and the page of a project come from one place, `components/project`, for every role.
- 6.2: The files go through the same pipeline as the photos of a property (GPS strip, new encoding, size and kind checks); a PDF is only taken when it is really a PDF.
- 6.2: Vercel said "Deployment rate limited" once on 27/12/2026: previews of work branches are off since then (PR #226).
- 6.3: A unit is booked or sold only once: the database decides (row lock and a trigger on `project_units`), tested with two at the same moment.
- 6.3: The page of a project on the website and in every panel is one component (`components/project/ProjectLook`); lists take the lowest price of a free unit from the database, no question per project.
- 6.3: CI of PR #228: the phone browser job was red once because the captcha frame of Cloudflare did not load on that runner (the security test that only looks for the frame failed too, the desktop job at the same time was green); the job was run once again and was green. No test was skipped.
- 6.4: Company and role of the one who asks come from two database functions (`app_company_id`, `app_company_role`) that the row-level security of every builder table uses; the guard `@Team` says the same per route, a route without it is for the owner only.
- 6.4: A team member is an account of its own with role BUILDER and a place in `company_members`; one open place per person and per email (unique index).
- 6.5: A customer of a project (`project_leads`) belongs to the company; name and number of one who asked stay in the enquiry and are read through the database function `lead_people`, only by who may see that lead.
- 6.5: Speed: the key of the encrypted fields is made once per purpose, and the calendar reads only what it shows (a month with 300 visits).
- 6.5: Small fix: a new black message was too long for 360px; the nightly test found it before the merge.
- 6.6: No second engine: the agreements of Phase 3.9 / 5.6 have one more kind, `PROJECT`; the units stand with the agreement (`agreement_units`) and are read live from the project.
- 6.6: Small fix: tests that shared a made-up broker name with an older test have names of their own.
- 6.7: The commission is worked out by the database when a unit is sold to a customer whom the broker gave (`project_deals`); undone when the sale is undone, never deleted.
- 6.7: Who registered a customer first is decided by the same table and the same keyed hash as in Phase 5.8.
- 6.7: Speed: the list of customers of a company was a little over its 200 ms on the machine of GitHub. All that stands beside a customer is now one question to the database, and "which company, which role" keeps its plan; every page of a builder is quicker.
- 6.7: CI of PR #236: one nightly browser job was red once because the captcha frame of Cloudflare did not load on that runner (security, search and settings tests waited for it, all others green); the job was run once again and was green. No test was skipped.
- 6.7: Staging check of Phase 6.7: 316 of 318 at once; the two others (one test, phone and computer) read a made-up record without the new list of commissions. The server always sends that list; the test was completed and passed on the same live version.
- 6.7: Staging check of Phase 6.6: 310 / 310 with website 3682b71 (one screenshot timed out while this machine was building; that test was run again alone and passed).
- 6.8: No second engine: the agreements have one more kind, `WORK`; the vendor reads the page of the project through the same loan as a broker, but no units.
- 6.8: Line 19 (advertisement / promotion) stays "Aadha bana": the PDF names only the words; what needs no money is built, the paid place waits for the plans of Part 11.
- 6.9: Nothing is stored for the report: it is counted each time from units, customers and visits (one grouped question per year), so a sale that is undone is out of it at once.
- 6.9: The final check found one thing missing and built it: "Itni property biki" on the public page of a company (V3-6) = sold units of its Live projects; hidden while it is 0.
- 6.9: Final check of Part 6 against the PDF (P2, V3-8, V3-9, V3-11, V4-2, V4-4 to V4-7, V5-23) and the 14 rules of the plan: all 23 lines are built, line 19 "Aadha bana" (paid place: Part 11). Nothing outside the PDF was added.
- 6.9: End of Part 6, small load test on staging (27/12/2026, `tools/load-test.mjs ... 600 15 site`): 600 answers, all 200, none blocked, half within 0.7 s, 95% within 2.1 s on the free test server.
- 6.9: Small fix, found by the nightly run on a slow machine: heart tapped and back at once showed the old heart while the save was on its way; it stays as tapped now (`_find/Heart.tsx`), and the browser test uses a slow save.
- 6.9: Small fix: a test account in demo has no end day; "Plan and bills" says "Free trial" for it now, also for a broker.

### Baad me poochna hai (Builder panel)

**Owner, 27/12/2026: yes to all 24, as advised ("sab salah theek").** They are decisions now. The same day he tested all nine phases (6.1 to 6.9): OK. The builder panel is locked.
- Point 6: every project gets its own RERA number, LATER ("baad me jodo"); with it the pin of the project on the map, as advised. Approved, not built. Phase 7.3 builds it, once he sends the master prompt of Part 7.
- Point 20: paid promotion of a project = the "Featured" place on top of the website and the app; he sets the price in Part 11.
Our advice stands first in each; built that way now.
1. (6.1) Company website par tab dikhti hai jab naam aur saal bhara ho, RERA badge ke bina bhi (badge sirf approve hone par). Salah: aisa hi rakhein. Badge ke bina roka to naye builder ko koi dekhega hi nahi.
2. (6.1) Office ka pata builder likhe to sabko dikhta hai; uska naam, phone, email kabhi nahi. Salah: aisa hi rakhein.
3. (6.2) Live project me kuch bhi badla to Aangan dobara jaanchta hai, tab tak website se hat jaata hai; project apne aap band nahi hota (property ki tarah tareekh nahi). Salah: aisa hi rakhein.
4. (6.2) Ek din me kitne project bheje ja sakte hain, woh "listings per day" wali ginti me hi aata hai. Salah: aisa hi rakhein.
5. (6.2) Project ka pata website par sabko dikhta hai (property me nahi dikhta). Salah: aisa hi rakhein, log site dekhne aate hain.
6. (6.2) Har project ka apna RERA number aur map par pin: PDF me nahi hai, isliye nahi banaya. Salah: baad me jodein, Gujarat me har project ka RERA number alag hota hai.
7. (6.3) Brochure website par login ke baad khulta hai. Salah: aisa hi rakhein, isse pata chalta hai kaun dekh raha hai.
8. (6.3) Website par kitne unit khaali hain aur daam dikhta hai, par kaun sa unit khaali hai yeh nahi. Salah: aisa hi rakhein.
9. (6.3) Live project ke daam, unit aur payment plan badalne par dobara jaanch nahi hoti (photo ya naam badalne par hoti hai). Salah: aisa hi rakhein, daam roz badalte hain.
10. (6.4) Sales Live project aur khaali unit dekhta hai, par khud book nahi karta. Salah: aisa hi rakhein, galat booking se bachega.
11. (6.4) Manager sirf Sales ko jod ya hata sakta hai; Manager ko sirf Owner. Salah: aisa hi rakhein.
12. (6.4) Team me sirf woh email jud sakta hai jo Aangan par naya ho. Salah: aisa hi rakhein (ek email = ek khata).
13. (6.5) Manager bhi company ke sab grahak dekhta hai aur Sales ko deta hai. Salah: aisa hi rakhein.
14. (6.5) Sales khud unit book nahi karta, Owner ya Manager karta hai. Salah: aisa hi rakhein.
15. (6.5) Jo grahak ek project me kisi Sales ke paas hai woh dobara poochhe to usi ke paas rehta hai. Salah: aisa hi rakhein.
16. (6.6) Samjhauta aur commission sirf company ka Owner dekhta aur karta hai, Manager nahi. Salah: aisa hi rakhein.
17. (6.6) Demo wala builder 3 broker ke naam dekhta hai aur poore demo me 2 broker ko project de sakta hai. Salah: aisa hi rakhein.
18. (6.7) Jo grahak builder ke paas us project me pehle se hai, use broker register nahi kar sakta. Salah: aisa hi rakhein.
19. (6.7) Commission sirf un unit par ginta hai jo samjhaute me hain, aur unit ke likhe hue daam se. Salah: aisa hi rakhein.
20. (6.8) Paid prachar kya ho? Salah: website aur app me sabse upar "Featured" jagah, daam Part 11 me aap tay karein.
21. (6.8) Vendor ko kaam sirf company ka Owner deta hai. Salah: aisa hi rakhein.
22. (6.8) Vendor ko project ka page dikhta hai par unit ki list kabhi nahi. Salah: aisa hi rakhein.
23. (6.9) Manager bhi poori sales report dekhta hai (bikri ki rakam ke saath). Salah: aisa hi rakhein, unit ke daam woh pehle se dekhta hai.
24. (6.9) Bikri us Sales ke naam ginti hai jiske paas grahak hai, us ke nahi jisne "Sold" dabaya. Salah: aisa hi rakhein.

## Raat ka kaam: Part 5 Broker panel (owner, 26/12/2026, ONLY the chat that gets his master prompt)

His "haan" covers, in this order, in one chat: **5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9**. No new "haan" and no new chat between them; then stop: Part 6 waits for his test.
What each phase holds: "Part 5 ke phase" in PROGRESS.md. When 5.9 is done, or when stopped by rule 5, CLAUDE.md section 19 and section 14 point 5 count again.

1. A phase starts only when the one before is complete: tests pass (both databases), every GitHub check green, merged with `tools/merge-when-green.sh`,
   Live on Render and Vercel, full staging browser test passes, Testing PDF, PROGRESS, OWNER-STATUS, guide and "Kya bana kya baaki" updated. No code of the
   next phase before that.
2. His QA stays pending: nothing gets "[x]" without his OK; write "bana, owner ka test baaki".
3. Build only what is in the PDF, DECISIONS.md or CHANGES.md. A business question does not stop the work: take the safest way and write it under
   "Baad me poochna hai (Broker panel)" with the advice first. No new feature of our own. Screens he said OK to stay as they are.
4. Database: only add. Delete no old data, do not touch the real members on staging, do not publish Terms, buy nothing.
5. An error not fixed in 2 tries, or a check that stays red: do not merge that phase, stop there and write why.
6. UI: CLAUDE.md section 23 for web AND phone, finished in the same phase, not one layout for all. A property is always the shared card and page (one look). Login and
   registration stay as they are.
7. **Private diary (V3-10, 5.5):** only that broker, ever. Encrypted; the check is in the server AND in the database (row-level security). Tests first: another broker, a customer,
   staff with every right, Super Admin and a test account of somebody else get nothing: not in lists, search, counts, errors, logs or exports. Super Admin's switch to look
   (V3-10) is Part 10; until it is built nobody but the broker sees it.
8. **Property of an owner / a private one:** the owner's name, number and full address never go to another broker, to the website or into WhatsApp (V3-9). A test for every such answer.
9. **Agreements:** the engine of 3.9 is used and completed, not built a second time. Nothing is shared before both accepted the same version; ended = access gone at once. Records are
   never edited or deleted (Super Admin keeps each one). The line "Aangan zimmedar nahi" where the PDF says it; commission is only a record, never a payment.
10. **Broker Network:** rules V3-9 and V4-8 are final: the broker who puts it in stays its owner, commission fixed beforehand, no bargaining later, first to register a customer has
    him. Two brokers at the same second: the database decides, with a test. A broker in demo sees only the glimpse (V3-11): the server leaves the rest out, not the screen.
11. Test and real data never meet. Broker in Switch panel becomes "Ready" with at least 3 test brokers (broker to broker needs two, "somebody else" a third); every new kind of
    property, deal, agreement and network state is in "Add test properties", so that he can try each one with a tap.
12. First an hourly scheduled task into the same chat ("kaam adhoora hai to files dekh kar wahin se aage badho"); delete it when all is done or stopped.
13. When the chat gets summarised: first CLAUDE.md, PROGRESS.md, DECISIONS.md, CHANGES.md and these rules again, then go on from there.
14. At the end ONE message in simple Roman Hinglish: which phases are complete, which one stopped and why; very simple QA steps, phase by phase (5.1 to 5.9), also as one Testing PDF;
    the questions with our advice; next job, model, new chat or this one, what is needed from him.

### How it is built (technical, decided by Claude Code)

- Hourly reminder of rule 12: scheduled task `trig_012NPauFcKJLtgB2Wz1pqAEU`, deleted at the end.
- 5.1: a profile has an id of its own, so the website never shows the id of a member. It is hidden when the account cannot work (demo over, blocked, deleted). Areas are only
  those of the broker's city in Super Admin's list. "Sold or rented out" = his own and those an owner had given him at that moment. The photo is cut square, without a logo.
  The Directory opens with Brokers until Builders are there (Part 6).
- 5.2: whose property it is stands in a table of its own (`listing_owners`), not in the property: name and number encrypted, and the database gives the row only to that broker
  (not to Super Admin, staff, another broker, and not to the system). So no other answer can carry it by mistake. When the property gets another owner the row does not go along.
  The pincode is a question of its own without a star and stays part of the private address; one inside the address is read by itself. The same form serves customer and broker.
- 5.3: customers, notes and visits of a broker are three tables that the database gives only to that broker. Words are encrypted; the search works with keyed hashes of the beginnings of
  names and of parts of the number (`common/search-keys.ts`, used again for the diary). Two accounts of one broker that get merged: the book goes along. "Today" is the day in India.
- 5.9: `figuresOf` (`broker/figures.ts`) counts everything in one grouped SQL question per day in India time; dashboard and report only add up days (query-count test). No table of sums: the numbers can never differ from the deals.
  A full-page screenshot of Playwright flips `min-width` for a moment, which shuts an open list: take such a picture of the visible part only.
- End of Part 5, small load test on staging (26/12/2026, `tools/load-test.mjs ... 600 15 site`): 600 answers, all 200, none blocked, half within 0.8 s, 95% within 2.3 s on the free test server.
- 5.8: a wish is an agreement of kind `NEED` without a property (`customer_needs` holds what is looked for, `customer_id` only the sender may read). A registration (`customer_claims`) is unique per property and blind index of the phone; the database function
  `customer_claim` takes the first and answers the others with name of the broker and time only. The screens ToBroker (choose, terms, last look) are shared with "Give to a broker".
- 5.7: the network is a table of offers (`network_offers`, one open per property) with fixed terms; "I am interested" makes an agreement of kind `NETWORK` on the same engine. The database itself holds the rules: only an ACTIVE broker, no second version of the
  terms, the five places counted under a row lock, a demo gets nothing but the glimpse from a function of its own. `listings.off_website` keeps a property off the website at the one place that decides what a visitor may read.
- 5.6: one more kind of agreement (`BROKER_BROKER`) on the engine of Phase 3.9, no second engine. What the other broker reads is the answer buyers get (`openFull`), so address, papers and owner can not come in by accident; row-level security opens the
  listing row only while the agreement runs. "Expired" and "over" are worked out from the dates at every reading, so no nightly job can fail and leave access open. "Deal done" / "Commission settled" are events of the append-only record, once per side (unique index).
- 5.5: the diary has tables of its own (`broker_contacts`, `broker_properties`, `broker_notes`, `broker_files`), with ONE policy: `broker_id = app_user_id()`. `app_can_access_user` is never used for them, so also a request of Super Admin
  reads nothing. Texts and files are encrypted by the server before they are stored; answers of writing carry only an id (they are kept for "no double work"), errors and logs only the kind of address, never a name.
  Contact and Excel files are read in the browser (`apps/web/src/lib/sheet.ts`, small library `fflate`), so a phone book never reaches the server unless he ticks the person.
- 5.4: `broker_deals` and `broker_deal_payments` are given only to that broker by the database, like his customers. A payment first locks its deal, so two at the same second are both counted.
  The commission in rupees is saved with the deal (the sums need no words to be opened). The box for a place (`_customers/PlacePick`) is shared by visits and deals.
- Nightly run (26/12/2026): it had outgrown its 15 minutes. Unit tests now have a job and a database of their own (they publish new Terms), the browser tests run in 4 parts side by side.
  Every phase also starts this run on its branch before the merge.

### Baad me poochna hai (Broker panel)

**Owner, 26/12/2026: yes to all 28, as advised.** They are decisions now.
Our advice stands first in each; built that way.

1. (5.1) "Verified" for brokers: advice: later, a tick by Super Admin after he has seen a paper (RERA number or shop licence). Now the Directory shows only what is true: years, sold count.
2. (5.1) A profile is on the website as soon as office and years are saved. Advice: keep it, no approval by Super Admin; he can suspend the account, then it is gone at once.
3. (5.1) Order in the Directory: a new mixed order every day, so that everybody has his turn. Advice: keep it until Featured (Part 11).
4. (5.1) The open properties of a broker on his public page: advice: not now, because the website says only the role of who listed, never the name.
5. (5.2) Super Admin does not see the name and number of the owner that a broker writes at his property. Advice: keep it private until the switch "Broker Private Data" (Part 10).
6. (5.2) Of an owner the name is needed, the number not. Advice: keep it; many brokers first write only the name.
7. (5.2) A broker has no limit of properties now. Advice: until the plans (Part 11) decide the number.
8. (5.2) A broker can also be the helper of "Add a property for me". Advice: yes, owners ask exactly them; the owner still approves it.
9. (5.3) The own customers of a broker are seen by nobody else, also not by Super Admin. Advice: keep it, the same as the private diary, until the switch (Part 10).
10. (5.3) A visit with an own customer (no account on Aangan) is told by the broker with the ready WhatsApp message; Aangan writes nobody. Advice: keep it, it costs nothing.
11. (5.4) A deal that is done does not mark the property as sold by itself; the app reminds the broker with a link. Advice: keep it, the owner of the property should decide.
12. (5.4) "This year" in the commission is the financial year (from 01/04). Advice: keep it, brokers do their accounts that way.
13. (5.5) The diary holds up to 5,000 contacts, 100 files and 10 photos a property. Advice: keep it while the free storage lasts; more can come with a bigger plan.
14. (5.5) "Download in Excel" holds the diary (contacts, property, notes), not customers and deals. Advice: keep it; customers and deals can come into the reports later if he wants.
15. (5.6) A property that an owner only gave to a broker by agreement can not be passed on to a third broker: the owner agreed with this one broker. Advice: keep it.
16. (5.6) The other broker never sees the full address, also after both said yes (his rule 5 of 26/12/2026 is stricter than V4-4); the broker who gave it arranges the visit. Advice: keep it, it protects the broker who has the owner.
17. (5.6) A broker can send 10 agreements a day, like an owner. Advice: keep it at the start, raise it to 20 if brokers ask for it.
18. (5.7) A property that is only in the Broker Network, not on the website, is also checked by Super Admin before other brokers see it. Advice: keep it, it stops wrong and double property in the network too.
19. (5.7) "At most 5 brokers": the first five who accept the terms get it at once, without a yes of the giver. Advice: keep it, "On request" is there for a broker who wants to choose.
20. (5.7) Until plans can be bought (Part 11) every real broker is in the demo and sees only the glimpse of the network (V3-11). Advice: fine until the launch; the test brokers show the full network.
21. (5.7) Taking a property out of the network does not end the agreements that are running; the giver ends each one himself. Advice: keep it, both said yes to a number of days.
22. (5.8) The name and number of a customer never go to the other broker, not even after both said yes; the two brokers call each other. Advice: keep it, it protects the customer and the broker who has him.
23. (5.8) A registration ("this customer was mine first") stays for good; it cannot be taken back, also when the customer is deleted from the list. Advice: keep it, it is the proof in a dispute.
24. (5.8) At most 30 registrations a day per broker, so that nobody tries out numbers to find the customers of others. Advice: keep it.
25. (5.9) The locked dashboard shows a "Target" bar, but nothing in the PDF says who sets a target. It shows instead the commission of all closed deals and how much of it has come. Advice: keep it; a target of his own can come later if he wants.
26. (5.9) Today's work (calls, visits, reminders) stands below the locked dashboard, not above it. Advice: keep it, the locked design stays as it is.
27. (5.9) "Earnings" are only what the broker wrote down as "Commission came", on that date; a period is compared with the same number of days before it. Advice: keep it, so every number is true.
28. (5.9) Call and WhatsApp on Home open the 10 newest customers; Share offers his own page and his Live properties. Advice: keep it.

## Raat ka kaam: Part 4 public website (owner, 25/12/2026, ONLY the chat that gets his master prompt)

His "haan" covers, in this order, in one chat: **4.1, 4.2, 4.3, 4.4, 4.5, 4.6**. No new "haan" and no new chat between them; then stop: Part 5 waits for his test.
What each phase holds: "Part 4 ke phase" in PROGRESS.md. When 4.6 is done, or when stopped by rule 5, CLAUDE.md section 19 and section 14 point 5 count again.

1. A phase starts only when the one before is complete: tests pass (both databases), every GitHub check green, merged with `tools/merge-when-green.sh`,
   Live on Render and Vercel, full staging browser test passes, Testing PDF, PROGRESS, OWNER-STATUS, guide and "Kya bana kya baaki" updated. No code of the
   next phase before that.
2. His QA stays pending: nothing gets "[x]" without his OK; write "bana, owner ka test baaki".
3. Build only what is in the PDF, DECISIONS.md or CHANGES.md. A business question does not stop the work: take the safest way and write it under
   "Baad me poochna hai (Public website)" with the advice first. No new feature of our own. Screens he said OK to stay as they are.
4. Database: only add. Delete no old data, do not touch the real members on staging, do not publish Terms, buy nothing.
5. An error not fixed in 2 tries, or a check that stays red: do not merge that phase, stop there and write why.
6. The website is LOCKED: `design-reference/Website-LOCKED.dc.html`, phone below 900px, web from 900px, 0.1% rule of CLAUDE.md section 3. Its sample properties,
   names and numbers are never shown. What has no data yet (banner, events, projects, vendors, profiles, featured) is not shown, or its link says "Jald aa raha
   hai"; no empty box. Where the design has "Featured", until Part 11 the newest real properties stand there under an honest heading; none = the section is away.
7. Without login a visitor never gets, also not hidden in the page or the API answer: the owner's name, number, email, full address, exact pin, survey number,
   PDFs, internal ids of members. The public answers have their own list of allowed fields, and a test for it. Place = area and the circle of 500 m, as in 3.6.
8. Test and real data never meet: a visitor or a real member sees only real Live property. Only a browser in which a test account of Switch panel is open sees
   the test properties on the website, so that the owner can try it. Such an answer is never put into a cache that others get.
9. Login and registration stay as they are. After them the member comes back to the same property: only addresses of our own website from a fixed list, never
   an address a visitor can put in (no open redirect). The enquiry, the daily limit and the captcha of 3.7 are used again, not built a second time.
10. Cached pages keep the strict CSP. A property that is sold, taken down, expired or whose owner is blocked goes from the website and its cache at once. While we
    are on the test link, search engines stay shut out (noindex); what Google needs is built and is switched on by an Environment Variable at the launch.
11. Company details on Contact: only what he gave; missing = that line is not shown, and it is written down under "Aapko kya karna hai". Nothing made up.
12. First an hourly scheduled task into the same chat ("kaam adhoora hai to files dekh kar wahin se aage badho"); delete it when all is done or stopped.
13. When the chat gets summarised: first CLAUDE.md, PROGRESS.md, DECISIONS.md, CHANGES.md and these rules again, then go on from there.
14. At the end ONE message in simple Roman Hinglish: very simple QA steps, phase by phase (4.1 to 4.6), as after 3.10a; also as one Testing PDF.

Rule 12: the hourly task is `trig_01SZkqiRUZbgSWKLZatREpUf`.

### Baad me poochna hai (Public website)

Advice first; until his answer it is as the advice says.
1. Bottom bar of the website on a phone: as in the LOCKED website (names under the icons, white, at the edge), not the floating bar of the panels. Advice: leave it.
2. "Support: 10 am - 7 pm, Mon - Sat" is from the LOCKED design; it is shown only because a support number is set. Advice: is the time right? If not, say the right one.
3. "Contact us" sends the message by email to the Super Admins (name, number, message). Advice: leave it; from Part 9 it becomes a ticket for the support team.
4. "Verified" on a property card is left out: nobody checks a property's papers yet, so the word would not be true. Advice: comes with the checked profiles (Part 5, 6).
5. "Featured properties" is called "New properties" until Part 11. Budgets for rent (not in the design): under 10,000 / 10,000 - 25,000 / above 25,000. Advice: leave both.

6. Pincode in the search: a member writes it only as part of his full address, so many properties have none. Advice: ask the pincode as a question of its own in the property
   form (Part 5, with the broker's form). Until then the search finds those whose address has it, and never shows it.
7. State, district and taluka in the search (Web Search): the lists have only cities and areas, and Junagadh is the only city. Advice: add them when the second district comes.
8. Order "Verified first" of the LOCKED design is left out (question 4); "Price: high to low" stands there, as in the panel. "More filters" is one button beside the order,
   because the LOCKED page has no place for it. Advice: leave both.

9. Google Maps on the website: everybody who opens the map counts against Google's free amount (we stop at 1,800 maps a month, then the free map takes over by itself).
   Advice: use Ola Maps or the free map for the website; both cost nothing.

10. Who listed it: without a login only the role ("Customer", "Broker"), not the name the LOCKED design draws there. Name and number come after the login. Advice: leave it.
11. "Price history" starts with the price at which the property went Live (for the ones that are Live already: today's price) and is shown only once the price has changed. Everybody
    sees that a price went down or up. Advice: leave it, the PDF asks for it; if an owner does not want it, we can make a switch.
12. A sold property has no Call or Save any more, only "This one is sold" and others like it. Advice: leave it.
13. Somebody who is logged in as a broker, builder, developer or vendor and taps Call on the website: his panel says "coming soon" there, the number opens only for a customer. Advice:
    leave it until Part 5: a broker then works with the owner or another broker through the agreement, not through an enquiry of a buyer.
14. "Recently viewed" and the saved ones stand in the customer panel ("Saved"), not on the website: the LOCKED design has no place for them, and without a login we would have to follow
    a visitor. What a customer opens or saves on the website counts there. Advice: leave it.

### Owner, 26/12/2026: app start, one look of a property, one-line message (Phase 4.7; standing rules)
His "haan" of 26/12/2026 for all three, with our advice included.
1. **What opens first.** The installed app: nobody logged in or login over (every role) = the public website; Customer = the public website; Broker, Builder,
   Developer, Vendor, Super Admin, Staff = their own panel. The web address opens the website for everybody. The menu of EVERY role has the button "Back to Aangan
   website". The website's header: "Log in" / "Register" without a login, "My panel" with one (straight to the panel; login over = login, then the own panel).
   The lock screen of Super Admin and staff stays as it is.
2. **A property looks the same everywhere**, for every role, now and in every later panel: the short card and the full page are the ones of the public website, from
   ONE shared component (`apps/web/src/components/property/`), so a change is made once. In the panels the card has a small heart in the corner of the photo.
   Own properties and Super Admin's check: the same look, plus what is needed there (state, Edit, Sold; full address, papers, Approve / Reject). Super Admin's LIST
   stays the table from his photos. Only the look: what can be done stays as it was.
3. **The black message** at the bottom (toast) is always ONE line, on every page, phone, Android app and web, in en / hi / gu, however long: as wide as the screen
   allows, the text a little smaller if needed, long texts written shorter; only a person's name may be cut with "…", the words of what happened stay whole. Only this
   message; question cards ("Log out?") and everything else stay as they are.

### Phase 4.7, technical decisions (26/12/2026)

- Start: the manifest opens `/start`, a small server route that decides from two cookies without asking the API (is a session there; did a panel role use this browser last), so nothing flashes.
  The second cookie (`aangan_panel`) holds only "1" and is only a hint: who somebody is the server says on every request. A session that turns out to be over ends on the website. An app that was
  installed before today still opens `/app` (an iPhone never changes that): it is sent to `/start` once. A test account of "Switch panel" changes nothing.
- One look: `components/property/` holds `PropertyTile` + `Tiles` (card) and `PropertyLook` + `Lister` + `Photos` (page). The website and the panels give them only what they add (heart, state, own
  buttons, address, papers) through slots. `one-look.spec.ts` fails when a panel draws its own card or page; an E2E test compares every part of the card and the page in the browser.
- For it the panel's answers also say who listed a property (only the role, like on the website) and the price history; no name, number or address more than before.
- Home shows 3 new properties beside each other instead of 4, and "Similar properties" 3, like the website: one full row.
- The words of the website count in the panel too: "₹45 L", "₹12,000 / mo", "Report this listing", "Similar properties".
- Message: `useToast` measures itself and makes the letters a little smaller before anything is cut; a name goes in separately and is the only thing that is cut.

### Phase 4.6, technical decisions (26/12/2026)

- Lighter pages: every page carried all texts of the seven panels (128 KB, 42 KB packed). Outside `/app` a page gets only the texts it needs (`publicTexts`, 26 KB packed); the panels
  get all of them from their own layout (`WithTexts`). `messages.spec.ts` follows every file of the website, login and registration and fails when one takes a text of the panels.
- Cache: hashed files for ever, photos in the phone as long as their link lives, and 5 minutes in the net of the hosting near the visitor (`CDN-Cache-Control`, only pictures, only under
  their signed link); cities, Aangan's own numbers and the preview photo 5 minutes. The pages and answers with properties are NOT kept: a property that is sold, taken down or whose
  owner is blocked must be gone at once (rule 10), and they are fast without it (about 40 ms more than a page without properties). When visitors become many, Cloudflare keeps them on the
  live server (SCALE-PLAN 3.5) with clean-up by tag; the answers are ready for it: the same for every visitor, a test account's answer is never shared.
- Google: name, line and own address (`canonical`) of every page in three languages; a property also as schema.org facts, only what stands on the page; `/robots.txt`; `/sitemap.xml` with all open
  properties (`GET /site/pages`: id and day, nothing else). All of it is built; until `SITE_INDEX=on` stands in the hosting at the launch (Part 12) every page says "noindex" and there is no
  sitemap. The test link may still be read, else WhatsApp could show no preview. "Directory" is out until there is somebody in it.
- Load test of the website (26/12/2026, 25 to 40 at once on the free test server): some answers were errors, because Prisma waits only 2 seconds for a free line to the database. Now 10 seconds
  (`FREE_LINE_WAIT_MS`), with a test. The test server is small: at 25 at once an answer takes 1 to 2 seconds there, alone 0.3; the size of the live server is measured in Part 12.
- Budget in CI: also the page of a property, and 35 KB for a page itself; the answers of the website have their p95 budget. `tools/load-test.mjs ... site` is the load test of the website.

### Phase 4.5, technical decisions (25/12/2026)

- Call, WhatsApp, Send enquiry, Save, Report: the way is the page of the same property in the customer panel, where the enquiry, its captcha and the number of a day of 3.7 are; nothing
  of it is built a second time. `then.ts` remembers two things in this tab: the property (fixed list, `rememberThen`) and what was tapped (`rememberTap`: number / save / report, only
  for this property, used once). So after the login or the registration the card for the number is open by itself. Nobody can make it happen with a link: it stands in no address.
- Logged in as a customer the page on the website asks the panel's own answer (`useOwn`): own property, saved, asked already; Save works there, and the property is on top of "Recently
  viewed". The page and the public answer stay the same for everybody; the number is never on the website, not even for him.
- Data theft (V5-24, line 23), checked: the public answers hold no name, number, address or exact place; 20 on a page, another number is refused; no download of all; numbers only by an
  enquiry, with a captcha and a number of a day (Super Admin sets it); too many requests from one place are stopped with an alert. The limit of a demo (V3-11) is for the brokers' network: Part 5.

### Phase 4.4, technical decisions (25/12/2026)

- `GET /site/properties/:id`: open, or sold within 30 days; everything else is 404 (also the page itself, so Google forgets it). Built field by field (`publicFull`), the test holds
  the list. A number, an email or a link cannot be in the owner's words: 3.2 refuses it when he writes them.
- Prices are kept by the database itself (`listing_prices`, trigger `listings_price_kept`): on going Live and with each new price while Live. The app can only read them.
- The preview of a link (WhatsApp): title, price, place, and `GET /site/properties/:id/photo`, the cover as a small JPEG, because not every app shows WebP and our own links end
  after 1-2 hours. Only real open properties; kept 5 minutes.
- "Share" in the customer panel sends the public page now, so whoever gets it can see the property without a login.
- Call, WhatsApp, Send enquiry, Save and Report lead to the property in the panel; the way through the login and back to it is the one of Phase 3.10 (`then.ts`, fixed list).
- Compared with the LOCKED file (390 / 1280, rendered beside it). Different on purpose: no "Verified", all answers instead of six, map and price history as cards of the same look
  (the PDF asks for them, the design does not draw them), Aangan's line about money under the contact card.

### Phase 4.3, technical decisions (25/12/2026)

- `GET /site/map` asks the same search as the list, without pages: the first 200 in the chosen order, and how many there are. Each property stands at the middle of its square of
  about 500 m (`nearOf`, as in 3.6) with nine fields; two neighbours therefore stand at one place.
- `GET /site/map-look` = `map/look` without a login (Super Admin's switch, free map by itself).
- Pins as in the LOCKED file: the price. What would lie on each other at this zoom is one pin ("5 properties"): a tap goes nearer, and at one place a card lists them.
- `view=map` in the address: Back from a property and a shared link open the map again; the map stands where it was left.
- Leaflet and the map are loaded only when somebody taps "Map"; the wheel of the mouse keeps scrolling the page. The line of the LOCKED file about its sample map gave way
  to "About 500 m around; not the exact place."
- The pictures of the map are one hook now (`useTiles`), used by the panels and the website.

### Phase 4.2, technical decisions (25/12/2026)

- `GET /site/properties` asks the same `PropertySearch` as the customer panel (`FindQuery` is shared), always 20 on a page (another `limit` = 400), as the visitor of 4.1.
- What is asked lives in the address of the page (`readSearch` / `searchPath`): Back, reload and a shared link show the same; every value that is not ours is left out.
- `listings.pincode` = the six digits out of the sealed address, written with it and once for older ones on start (`PincodesService`). It is in no answer. It is left out of
  `listing_look`, so nothing that was approved changes.
- The words of a search are looked up one by one ("Zanzarda, Junagadh"), also in the panels: they find the same as before, and more.
- "Near me": the browser asks the API with the place rounded to about 100 m; it is never in the address of the page. No place = all places, and the page says so.
- The strip of kinds on a phone moves by itself and follows the finger, as in the LOCKED file; it stands still for who wants less motion or goes through it with Tab.

### Phase 4.1, technical decisions (25/12/2026)

- A visitor is an actor of his own in the database (`app.visitor`, policies `listings_visitor`, `listing_files_visitor`): he can read only Live, public, not expired
  properties of open real accounts, whatever the code asks. `listings_by()` says only the ROLE of the owner. The public answer is built field by field (`publicLine`)
  and a test holds the list of allowed fields. PostgreSQL only, so it runs on both databases.
- `SiteWho` decides who asks: a visitor, or the open test account of Switch panel (rule 8), then the test properties come instead. Every answer is private / no-store.
- The start page is made on the server (properties are in the first HTML); if the API is asleep the page opens at once and asks again by itself.
- "Contact us": captcha, 3 messages a day from one number, 50 a day in all; kept in `site_messages` (only the system can read it).
- `X-Robots-Tag: noindex, nofollow` on every page until `SITE_INDEX=on` is set in the hosting at the launch; the panels never get into Google.
- Cookies: Aangan has only needed ones, so one line with OK (once), no choice that would mean nothing.
- Look: compared with the LOCKED file rendered beside our pages (same fonts), sizes measured in the browser. Different on purpose: no ads (Part 10 / 11), phone field with +91
  and "Send" grey until all is right (section 3, Validation), no sample names, no "Verified".
- Properties and the page of a property say "Coming soon" until 4.2 / 4.4.

## Lamba kaam: Customer panel poora (owner, 25/12/2026, ONLY the chat that gets his master prompt)

His "haan" covers, in this order, in one chat: **2.9, 3.5b, 3.6, 3.7, 3.8, 3.9, 3.10**. No new "haan" and no new chat between them; then stop: Part 4 waits
for his test. What each phase holds: the lists "Part 2" (line 28, 29) and "Part 3 ke phase" in PROGRESS.md. When 3.10 is done, or when stopped by rule 5,
CLAUDE.md section 19 and section 14 point 5 count again.

1. A phase starts only when the one before is complete: tests pass (both databases), every GitHub check green, merged with `tools/merge-when-green.sh`,
   Live on Render and Vercel, full staging browser test passes, Testing PDF, PROGRESS, OWNER-STATUS, guide and "Kya bana kya baaki" updated. No code of the
   next phase before that.
2. His QA stays pending: nothing gets "[x]" without his OK; write "bana, owner ka test baaki".
3. Build only what is in the PDF, DECISIONS.md or CHANGES.md. A business question does not stop the work: take the safest way and write it under
   "Baad me poochna hai (Customer panel)" with the advice first. No new feature of our own. Screens he said OK to stay as they are.
4. Database: only add. Delete no old data, do not touch the members on staging (2.9 only adds its marked test accounts), do not publish Terms, buy nothing.
5. An error not fixed in 2 tries, or a check that stays red: do not merge that phase, stop there and write why. Exception 3.5b: without the Ola key, or if
   Ola does not answer, finish it with the Free map and the switch, write what is left, go on.
6. Ola Maps key: `OLA_MAPS_API_KEY` in Render (he may put it there any time; missing = the server still starts, Ola cannot be chosen in the switch). What a
   browser sees of a key is limited to our own domain. This container may not reach Ola: then check on staging, or ask him to allow the host.
7. 2.9 is security work: tests first for "a normal member, staff, or a locked session can never open it", "never a real member's account", "no admin right
   while testing", "ends with the admin's login". Login and registration stay byte for byte as they are for all others.
8. What needs the broker's own panel (3.9) is built on the customer's side with the real server part, so a broker's answer works; the rest of the broker's
   screens is Part 5 and is written down as left.
9. First an hourly scheduled task into the same chat ("kaam adhoora hai to files dekh kar wahin se aage badho"); delete it when all is done or stopped.
10. When the chat gets summarised: first CLAUDE.md, PROGRESS.md, DECISIONS.md, CHANGES.md and these rules again, then go on from there.

At the end ONE message in simple Hinglish: which phases are complete, which one stopped and why; per phase what was built, test link, 3-5 test steps; the
questions with our advice; the PR number of each phase; next job, model, new chat or this one, what is needed from him.

Rule 9: the hourly task is `trig_01DmyzBAW7TumhWediyK8yMM`.

### Owner, 25/12/2026: his answers after the Customer panel ("haan" to everything as advised)

1. All 26 questions of the list below: **as advised** ("jaisi tumhari salah hai waise hi"). The list stays as the record of what was asked. What still has to be done:
   - Before the launch: Ola Maps key (5), our own website address for the free map (6), his lawyer reads the rent agreement (17).
   - Google Maps is not used (4).
2. Points for invited friends (13), to be built with Featured and plans in Part 11, until then they are only counted. Never money. 100 points per friend:
   - Customer: 3 friends (300 points) = one property 7 days "Featured".
   - Broker, Builder, Developer, Vendor: 5 friends (500 points) = 7 free days of the plan.
   The numbers get a place in Aangan control with "Reset to default", like every setting.
3. Records of agreements: they stay for ever as his proof in a quarrel, also when the property is deleted or an account is closed. New: Super Admin > Settings >
   Aangan control > Agreements. "Export as a file" and settings come in Part 10; print / save as PDF works now.
4. Test accounts and test properties: standing permission, as many as needed, "never ask me again". They are real rows with a mark; only test accounts and
   Super Admin see them. Rule in CLAUDE.md section 5.
5. The arrow beside the title on every page of every panel except Home, now and in every later panel. Rule in CLAUDE.md section 3.
6. A member's own property stays visible in his search, with the words "Your own property" (as built).
7. Server: Hostinger KVM 2 in Mumbai as planned (not AWS, not a bigger KVM at the start). It starts with a fresh, empty database: only the lists, the outline of the
   Terms and the test accounts come by themselves (migrations); nobody's test data goes along. The site of today stays as the test site.

How it was built:
- `users_test_role_key` (one test account per role) is gone; accounts are opened by their id. Customer 1 sells, 2 buys, 3 is empty, 4 owns the other test properties (so 1 to 3
  keep free places); Broker 1 and 2.
- Number of a test account: `+91 00000000NN`. A mobile number in India starts with 6 to 9, so it can belong to nobody. No hash is kept: no login, no search finds it.
- Test properties are written as their owner (row-level security allows nothing else), then decided by the system. Pictures are drawings of our own in `apps/api/data/test-photos`.
  "Add test properties" adds only the missing ones (known by their description); it needs a fresh authenticator check and stands in the change log.
- `GET admin/agreements...` only reads; there is no route that changes a record.
- The small links "< Settings", "< All members" and the like on Super Admin's pages are gone: the arrow does their work.

### Baad me poochna hai (Customer panel)

ANSWERED 25/12/2026: all as advised (see above). His questions for the end of this long job, our advice first.

1. (2.9) Something typed but not saved is gone when the lock screen comes. Advice: keep it so, because nothing of the page may stay behind the lock. An added
   property saves itself, so nothing of it is lost.
2. (2.9) One test customer cannot send an inquiry to himself. Advice: a second test customer ("Test Buyer"), so that seller and buyer can both be tried.
3. (2.9) Test accounts and real members see nothing of each other, in no direction. Advice: keep it so, also for the brokers (3.9).

4. (3.5b) Google Maps wants a bank card for its key and sends a bill above its free amount. Advice: stay with the Free map or Ola Maps; Google only if he
   wants it himself. Our own brake (1,800 opened maps and 4,500 searches a month) already stops below the free amount of Google.
5. (3.5b) The free search is a gift of OpenStreetMap: one search a second for the whole website, no search while typing. Good for the start, not for many
   members. Advice: put the Ola Maps key into Render before the launch and try it in Aangan control > Map.
6. (3.5b) The free search wants to know which website asks. Now we send only a neutral name. Advice: allow our own website address there from the launch on
   (`MAP_CLIENT_NAME` in Render), so that they can write to us instead of blocking us.

7. (3.6) A buyer never sees the full address or the exact pin, only a circle of about 500 m on the map. Advice: keep it so; the owner tells the exact place
   himself when they talk (Phase 3.7).
8. (3.6) "Still available?" left without an answer 3 times (over all properties of an owner) = his properties stand lower under "Newest first" until he answers
   in time again (V3-7 says "again and again", no number). Advice: 3.
9. (3.6) No filter for size, because a vigha is not the same everywhere. Advice: keep it so. "Verified first" comes with the brokers and builders (Part 5 / 6),
   only they have the RERA badge.
10. (3.7) One member may contact 10 owners a day and send 5 properties a day for approval. Advice: 10 and 5; he can change both in Aangan control > Listings.
11. (3.7) The number of the owner opens only after the buyer's own name and number went to him, both at once (V3-4). No number is ever half shown. Advice: keep it so.
12. (3.7) News about an enquiry or a visit is seen inside the app (a small number at "Enquiries"). Push and email come in Part 10. Advice: keep the order.
13. (3.8) What are the points for an invited friend worth? Advice: later one free "featured" place for a property, never money. Now: 100 points per friend
    are only counted, and the page says honestly that it will be told soon.
14. (3.8) A customer may have 5 open requirements at a time. Advice: 5; enough for a family, too few for a hidden broker.
15. (3.8) Stars for an owner without written words, shown from 3 people on. Advice: keep it so until Super Admin can check texts (Part 10).
16. (3.8) A reported property stays up until Super Admin looks. Advice: keep it so; later perhaps "hide by itself after 3 different members".
17. (3.8) The words of the rent agreement are a draft of ours. Advice: before launch let your own lawyer read it once, also in Hindi and Gujarati.
18. (3.9) A property is with one broker at a time, and only one request is open at a time (after a "no" or after taking it back the next broker can be asked).
    Advice: keep it so; two brokers for one property is what they quarrel about.
19. (3.9) "Only the broker sells it" is a promise between the two that stands in the record; Aangan does not stop the owner from selling it himself.
    Advice: keep it so.
20. (3.9) While a broker has the property, new buyers get the broker's number, not the owner's. Buyers who asked in that time stay the broker's after the end; new
    ones come to the owner again. Advice: keep it so, else the broker works for nothing.
21. (3.9) Brokerage: percent of the price up to 20, or rupees; for rent always rupees, one month of rent is filled in and can be changed. Time: 30, 60, 90
    (chosen at the start) or 180 days. Advice: keep it so.
22. (3.9) The answer has to come within 7 days (as in the PDF); at most 10 new agreements a day per member; at most 20 changes of the terms in one agreement. Advice: keep it so.
23. (3.9) Only brokers of the same CITY are shown, not yet of the same area: brokers write their areas in their own panel (Part 5). By name every broker is found.
24. (3.9) The link "Add a property for me" works 7 days, for one person who has a customer account; 5 open links at a time. Brokers and Support as helpers come with
    their panels (Part 5, Part 9). Advice: keep it so.

25. (3.10) "No internet" keeps the last 30 properties a customer opened or saved, for 30 days, only when he logged in with "Remember me"; the phone
    number of an owner is never kept. Advice: keep it so; a stolen phone then shows nothing private.
26. (3.10) "Undo" stands 8 seconds on the screen. When a broker or helper agreement ended with the delete there is no Undo (the other side was already
    told). Advice: keep it so.

### Phase 3.10, technical decisions (25/12/2026)

- **Near me**: the place of the phone is asked only after a tap, rounded to about 100 metres, sent only with the search, never stored or logged. The
  distance is measured to the middle of the rounded square of the property (0.005 degrees), never to its pin: asking from several places cannot find the
  house. 2 / 5 / 10 / 25 km, start 10; order "Nearest first" exists only then. A property without a place on the map is not found this way; the empty
  screen says so.
- **Undo**: the server takes a property back for 10 minutes, the screen offers it for 8 seconds. Files of a deleted property or a deleted photo leave the
  storage only after that (a timer every minute, works after a restart, more than one server at a time). Restore needs a free place again. No Undo when an
  agreement or helper link was ended by the delete.
- **No internet**: the service worker still keeps no page and no API answer. The app itself writes a ready-to-read copy (text + 5 small photos) of what was
  opened or saved into its own browser cache; `public/offline.js` shows it. Only what every buyer sees; gone with Log out, another member, or when the server
  says "not logged in". Without internet a member stays on his page instead of being sent to the login card; Super Admin and staff as before.
- **Lite mode** is a setting of the device (cookie) for every role; until it is chosen it follows the phone's own data saver. Small photos, map and video
  after a tap, no photos in the offline copy.
- **Share on WhatsApp** = the open wa.me link with type, price, area and the page; no provider, no owner's name. The page asks for the login first and then
  opens (`_agreement/then.ts`, a fixed list of addresses); the public page comes with Part 4.
- **Dashboard** (`GET /customer/home`, one request): four numbers per mode, next visits, newest enquiries, newest properties of the member's city; only what
  is built, no empty card. Finished parts of Home stay as they were, only the numbers are above and the lists below them.

### Phase 3.9, technical decisions (25/12/2026)

- The agreement engine was planned for Part 5 (line of 15/12/2026). It is built now, because rule 8 of the long job wants the customer's side with the real server
  part. It knows the kinds "owner and broker" and "written for the owner"; the other kinds of V4-2 are added in Parts 5, 6 and 8.
- Tables `agreements`, `agreement_versions`, `agreement_events`, `helper_links`. The database itself refuses to change or delete a version or an event, shows an
  agreement only to its two members (row-level security) and never lets test and real accounts meet. Kept with every tick: when, and the exact words of
  Aangan's line in the language that stood on the screen.
- "No answer in time" and "its days are over" come from the dates when somebody looks, not from a nightly job: a free server that sleeps can not forget one.
- Before the yes the broker sees a glimpse (photo, kind, area, price). Address, all details and both numbers open with the yes, checked by the server at every
  request; with the end they are closed at once. Terms may not hold a number, email or link (else the two would talk before the agreement).
- The yes names the version that was read. When other terms came meanwhile, the server refuses and the screen shows the new ones.
- Changed terms while an agreement goes on: the old ones count until both agree on the new ones.
- The brokers come ten at a time in another order at every opening (one order while turning pages), never with a number; what the list gives back to choose is
  sealed for this member and this property, so nobody can collect broker accounts from it. Not shown: over, blocked, or 30 days without a login.
- "Add a property for me": a link with a code. The helper logs in, fills in the usual pages, sends it to the owner; the owner reads all and says yes = the property is
  his and goes to Aangan for the check. It never takes a free place of the helper. Not logged in: after the login the link opens again (kept only in this tab).
- PDF: "Print or save as PDF" of the phone, like the rent agreement (3.8). Super Admin sees the agreements on the property's page.
- For the broker only what this needs: Home with "My agreements" and "Enquiries". Left for Part 5: his panel, his customers, broker to broker, Broker Network.
  Left for Part 10: the record page with search, settings and switches per kind, push. Left for Part 11: the two paid "Featured" places on top of the list.

### Phase 3.8, technical decisions (25/12/2026)

- A requirement asks the same things as the search and uses the same search, so "Fits now: 12" and the list behind it are always equal. Needed: kind, city
  and a budget; everything else is open. Nobody but the member himself reads it now; brokers who offer something for it come in 3.9 and Part 5.
- Kept, never deleted: "Close" puts a requirement away, "Open again" brings it back.
- Report: one member, one report per property, at most 10 a day. The owner never learns who said it. A report hides nothing by itself (else a rival could
  take down a good property): Super Admin sees it on his Home, under Listings > Reported and on the property, with who and why, then takes it down or says
  "All fine, it stays" (change log). A member said "sold" and Super Admin agrees = "Take down" with a reason.
- Stars only from somebody who really asked the owner; one per owner, can be changed. Others see the average from 3 people on, never who gave them, never with
  fewer, because then the owner could guess. No free text: ready words only, until there is moderation (Part 10).
- Invite: a code of 10 letters and digits in the link, no name in it. Registration looks the same as before; a wrong or old code is left out silently, so
  nobody can try which codes exist. Points count only when the friend did something real (an enquiry or a property that was approved), and not
  from the same device. The database counts them each time from what happened, so there is no number that somebody could change.
- Rent agreement and police form: written only on the screen, nothing goes to the server, nothing is kept; the phone prints it or saves a PDF. "DRAFT" stands on
  the agreement. No amount of stamp duty and no official form is given, because they change; the steps say who to ask.
- Loan: what to do and what to keep ready, then Call / WhatsApp to Aangan. No bank is named and no interest is given; Aangan arranges no loan.
- Help: ready questions and answers + Call / WhatsApp. Tickets and small videos are Part 9. Plan for a customer: how many free places are used;
  paid plans come with Part 11.

### Phase 3.7, technical decisions (25/12/2026)

- "Lead" of the PDF = one line in the table `enquiries` per property and person, whatever was tapped first (Call, WhatsApp or visit). Asking again opens the same one.
- The database itself decides who the two people are (trigger) and shows an enquiry only to them (row-level security). Name and number come from one
  database function that answers only between the two. The buyer never gets status, note or "opened" in an answer.
- Before an enquiry: login, then the captcha (V5-25), then the number of the day (V5-24), then name and number go both ways. Calls and WhatsApp are the
  phone's own (`tel:`, `wa.me`); no company in between, nothing is paid. "Call masking" = no number before the enquiry; hidden calls through a company cost money.
- A visit: one proposes a full hour from 08:00 to 19:00 within 30 days, the other says yes, no or another time. Always Indian time, also on a phone abroad.
- The owner tapping Call or WhatsApp moves "New" to "Contacted" by itself. His note is stored encrypted, nobody else reads it, also not the buyer.
- A closed or blocked account: name and number are gone for the other one, the line stays. Two accounts put together or a property given to another
  owner by Super Admin: its enquiries go along.
- The numbers of a day start at midnight in India. Super Admin: Aangan control > Listings, authenticator code + change log + Reset to default.
- Super Admin's own list of leads is Part 10 (PROGRESS, "Super Admin rest"). Broker, Builder, Developer, Vendor get their enquiries in their own Parts.

### Phase 3.6, technical decisions (25/12/2026)

- What is open for others is decided in the database (row-level security, policy `listings_market`), only for a request that says "I look for a property".
  A forgotten filter shows nothing instead of too much; papers (PDF) are never readable that way. The answer is built field by field: never the owner,
  the full address, the survey number, the exact pin (rounded to a square of about 500 m), or dates that say something about the owner.
- Search only behind `PropertySearch` (now PostgreSQL; a search engine later = a new adapter). Pages go on from the last seen property, never by offset.
- A property of a suspended, blocked, waiting or closed account is not found (`owner_away`, set by the database); it is back when the account is open.
- Sold ones: not in the search, but their page opens for 30 days with "Sold" and others like it (V3-6); also in "Saved" that long.
- Only customers for now. Broker, Builder, Developer search in their own Parts. "Compare", "Search alert" and "Meri najdik" are lines of later phases.
- Call, WhatsApp, inquiry and visit on the property page: "coming soon" until Phase 3.7.

### Phase 3.5b, technical decisions (25/12/2026)

- One company draws the map and finds the places. Places of one company never stand on the map of another one (Google's terms), so when the search has
  to fall back, the map falls back with it.
- Ola: its key never reaches a browser. The pictures come through our server, with a signed address that the API gives only after a login and that ends
  after 1 to 2 days. Google does not allow that way; its browser key is seen, therefore a key of its own, limited to our website and to the map pictures.
- The free map takes over by itself: limit used up = 2 minutes, no answer 3 times in a row = 5 minutes, key refused = 10 minutes, then the company is
  tried again. If only one phone gets no pictures, that phone alone changes to the free map. Every one is one line "SUPER ADMIN ALERT" in the log per hour.
- Starts with the Free map: an Ola key that is only set changes nothing until Super Admin chooses it (authenticator code, change log).
- A property keeps latitude and longitude, nothing else. Google allows to keep a place it found only for 30 days; the pin the member puts and moves himself is
  his own. If Google is ever chosen, look at its terms again.
- Free search: one question at a time for the whole server, an answer is kept for 30 days (keyed hash, so nobody can read who looked for what), at most a few
  wait, others hear "many are searching now". With more than one server the pace has to go into Redis (Part 12).
- NOT CHECKED, said honestly: from this machine neither Ola nor OpenStreetMap nor their documents can be reached. The addresses of Ola come from public
  code of others, its free amount and "no card" from a page of others. The hourly check (`/api/v1/health/ready`, `map`) says ok only when the Ola key gives a
  picture AND a search (for Google only the key of the map is checked, its searches cost). So whether "Zanzarda Road" and "Shantivan Apartment" are found is seen only by trying them in Aangan control > Map > "Try it here".

### Phase 2.9, technical decisions (25/12/2026)

- The lock is not a flag: a Super Admin / staff login is locked when its last use is 30 minutes old. So nothing can forget to set it. Every route
  answers 423 `LOCKED`, only log out and unlock are allowed (tests go over the routes). Requests the screen sends by itself are no use, as before.
- 12 hours after the login it ends for good, also when it was used all the time. Before, 30 minutes without use ended it and there was no other end.
- The website throws the page away when it is locked (not only a cover over it). After the computer slept for more than 30 minutes nothing is shown until
  the server has said how it stands.
- Test accounts: a mark in the database (`users.is_test`) that no code can set or take away (trigger); the database also refuses a test session for a
  real member and any other session for a test account. Their emails end in `.invalid`, which no mail server in the world delivers to.
- While testing, the browser has two cookies: his own login and the test session, which counts only together with that very login. Ended, locked, logged
  out, switched off = the test session is over at once. An old test cookie is refused, the request is never done as Super Admin.
- Test and real are kept apart by row-level security (`app_tests()`), not by each query: a forgotten filter shows nothing instead of too much.
- The first opening agrees to the Terms / Privacy for the test account, like a registration. A new version asks it again, so that can be tried too.
- What an email, a phone or a login of its own needs (change email, two-step login, data request, delete, log out everywhere, RERA) is closed for a test
  account: it has none.

## Raat ki chhoot 25/12/2026 (owner, ONLY this one night, only the chat that gets his prompt)

He sleeps; his "haan" for this night covers, in this order, in one chat: **2.8, 3.1, 3.2, 3.3, 3.4**, and **3.5 only if there is time and
credit left**. Then stop: 3.6 waits for his test, because search and contact stand on what these phases build. No "haan" and no new chat
between these phases. From the morning message on, CLAUDE.md section 19 and section 14 point 5 count again. What each phase holds: the list
"Part 3 ke phase" in PROGRESS.md.

1. A phase starts only when the one before is complete: tests pass (both databases), every GitHub check green, merged with
   `tools/merge-when-green.sh`, Live on Render and Vercel, full staging browser test passes, Testing PDF, PROGRESS, OWNER-STATUS, guide and
   "Kya bana kya baaki" updated. No code of the next phase before that.
2. His QA stays pending: nothing gets "[x]" without his OK; write "bana, owner ka test baaki".
3. Build only what is in the PDF, DECISIONS.md or CHANGES.md. A business question does not stop the work: take the safest way and write it
   under "Subah poochna hai (25/12/2026)" with the advice first. No new feature of our own.
4. Screens he has said OK to stay as they are; 2.8 only adds to the dashboard what his photos show.
5. Database: only add. Delete no old data, do not touch the members on staging, do not publish Terms, buy nothing.
6. An error not fixed in 2 tries, or a check that stays red: do not merge that phase, stop there and write why. One exception: if only the photo
   storage does not work (rule 7), leave out 3.3, write it down, and go on with 3.4 and 3.5.
7. Photo storage: he put `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` into Render on 25/12/2026 (Supabase Storage, S3
   protocol). Seen from here: only that the API started again and is healthy; the keys themselves are NOT tested yet. Our own code makes the
   bucket(s). Wrong or missing keys must not stop the server or the deploy this night: `/health/ready` says `storage: ok / fail`, uploads
   show a plain message. Free plan: 1 GB in all, 50 MB per file.
8. Free things only (CLAUDE.md section 14): the map without a paid key; what the free server cannot carry (virus scanner) is written down
   honestly as left, never as done.
9. First an hourly scheduled task into this same chat ("kaam adhoora hai to files dekh kar wahin se aage badho") and a one-time one at 06:15
   India time on 25/12/2026 ("limit wapas aa gayi hai, wahin se aage badho"; his 5-hour limit comes back at 06:10). Delete both when all is
   done or when stopped by rule 6.
10. When the chat gets summarised: first CLAUDE.md, PROGRESS.md, DECISIONS.md, CHANGES.md and these rules again, then go on from there.

Morning: ONE last message in simple Hinglish: which phases are complete, which one stopped and why; per phase what was built, test link, 3-5
test steps; "Subah poochna hai" with our advice; the PR number of each phase; next job, model, new chat or this one, what is needed from him.

### Owner, 25/12/2026: OK for everything; decisions for the night

- He tested everything built so far, also Back on view-only cards and the questions in registration / login: OK, locked.
- Dashboard: "My notes", calendar with the week strip, and the free From - To date range are approved (they were a suggestion). A tap on a day in the
  calendar shows the work of that day in "To do today"; back on today = as now.
- Free listings of one customer: **3** (P5 "tay ki hui limit"). Super Admin can change the number himself (Aangan control, with "Reset to
  default", authenticator code and change log). Paid plans come in Part 11; until then a full limit says so in one plain line.
- Order: the dashboard first (small, photos ready), then Part 3.

- The two scheduled tasks of rule 9: `trig_018xvGyYx1BbYYhyxvJTzfhY` (every hour) and `trig_01M5BxSEtE3j4jg6hsucsGVt` (once, 06:15). Both are deleted at the end.

### Subah poochna hai (25/12/2026): questions of the night, our advice first

1. (2.8) A day tapped in the calendar shows: work that came in on that day and still waits, and demos that end on that day. Work already
   finished is not shown again. Advice: keep it so ("Who changed what" has the finished work).
2. (3.1) Old customers (registered before today) also see the four short questions once, on their next visit; "Skip" closes them for
   ever. Advice: keep it so, else Super Admin never learns whether they buy, sell or rent.
3. (3.3) Should a property need at least one photo before it can be sent to Aangan? Now: no, the step says that good photos bring more buyers.
   Advice: keep it free for now; Super Admin sees a property without photos at the approval and can send it back.
4. (3.4) After "Still available?" the owner has 3 days to answer; then the property hides itself until he says yes. The PDF names no number.
   Advice: keep 3 days.
5. (3.4) A new price on a Live property is shown at once, without a new approval; every other edit goes to approval again. Advice: keep it so.
6. (3.4) "Still available?" and "Renew" are shown inside the app only (Home and My property). Email and phone messages come with the
   notifications in Part 10. Advice: keep it so.
7. (3.5) The survey number of farm land is seen only by the owner and Aangan, not by buyers; the same for the 7/12 PDF. Advice: keep it private,
   it leads to the owner's name; the owner can show it in person.

### Owner, 25/12/2026: his test of the night: OK, 7 answers, and the list for Phase 3.5a and 3.5b

- He tested 2.8, 3.1, 3.2, 3.3, 3.4 and 3.5: OK. The 7 questions above: all as advised.
- He finds the form "Add property" cluttered from step 2 to the last one: too much at once, hard words, not clear what is needed. The list below was
  discussed with him in chat and is final. It wins over the PDF, over the 3.1 - 3.5 decisions, and over "finished screens stay as they are" for
  exactly these points. Two phases, his test after each: **3.5a = A to E and G, 3.5b = F**. Then 3.6.

**A. Form "Add property" (web and phone, 3 languages, all kinds of property)**
1. Step 1 stays exactly as it is. Step 2 to the last get a new, structured look: small cards, one subject per card with a clear heading, plain
   words a person without schooling understands, few questions at a time.
2. A red star on what is needed. Everything else is closed under "More information (not necessary)" and opens with a tap.
3. "Next" is off = one line says what is still missing.
4. Size and its unit (sq ft, vigha ...) on one line.
5. "On which floor is the flat?" with buttons Ground, 1, 2, 3 ...; then "How many floors has the building?". Never again "0 = ground floor".
6. Newly needed: flat = floor, floors in all, ready or being built; house / bungalow = floors in all, ready or being built; shop / office = floor;
   a home on rent = furniture; farm = water, road; factory / godown = zone. ("Ready or being built" is asked only for selling, as now.) Photos stay
   optional. Properties already sent or Live are not touched; the new questions come when one is edited or sent.
7. A "?" button in every step: help for THIS step only (what is asked, how to fill it in). Opens in the language chosen in the app; English / Hindi /
   Gujarati can be tapped inside the card.
8. The photo step says the limits: photo 20 MB, video 50 MB, PDF 10 MB, and what papers are for (title deed, Index-2, tax bill; farm 7/12, 8-A; not
   necessary; only the owner and Aangan see them).

**B. Video**
9. 4 minutes in place of 1 (wins over the PDF).
10. Super Admin > Aangan control > Listings: minutes of a video, ANY whole number from 1 to 60 as he likes (his last word: not 1 to 4). Default 4,
    "Reset to default", authenticator code, change log. The server checks it too. Videos already there stay when the number goes down.
    Told him: the free storage takes 50 MB per file and 1 GB in all until our own server. So the phone makes a longer video smaller to fit in 50 MB
    (bitrate worked out from the length); the longer, the less clear, and it takes as long as the video. The setting shows this in one plain line
    when more than 4 is chosen; a video that cannot be made to fit gets a clear message.

**C. Free limit and drafts**
11. No free place left: said at the start of the form already ("your 3 free places are full; you can fill it in, it stays as a draft").
12. Sending without a place: the property stays complete as a draft with the reason: "Not sent to Aangan yet: the free limit is used up. Plans are
    coming soon." (Buying a plan comes in Part 11; then the button leads there.)
13. Customer's Home, at the very top: a card for every draft (complete but no place; or half filled), softly pulsing orange mark (no hard blinking;
    still with reduced motion), until it is sent or deleted. A place gets free = "You can send it now".

**D. Rent and sold**
14. A rented-out property put up again with nothing changed: straight to Live, 60 new days, no review, if a free place is open (later: or a plan). No
    place = draft with the reason (12).
15. Photos, address or any detail changed = review. Only rent or deposit changed = straight to Live.
16. A SOLD property put up again always goes to review (the owner may be another person now).

**E. First questions and "About me"**
17. "Skip" goes away. Who skipped before is asked once more. Log out must stay possible from there.
18. What I am (buyer, seller, rent, farming, factory) can be changed later, as now.
19. Bug: "Change phone number" and then Back must come back to the same card of the questions with the answers kept, also from "About me > Change".
20. A city that is not in Super Admin's list may be typed; then a line says "Aangan is coming to your city soon". Cities of the list are the buttons.

**F. Map (Phase 3.5b)**
21. A search box on top of the map: road, area, apartment.
22. "Where I am now": wait a few seconds for the best fix of the phone, and show within about how many metres it is right.
23. "Map provider" switch for Super Admin like Payment: Ola Maps / Google Maps / Free map. Authenticator code + change log; a provider without a key cannot
    be chosen; provider down or its limit used up = Free map by itself; pins already set stay (we store only latitude and longitude). A new company
    later = one new adapter, then it is in the switch too.
    - Start with Ola Maps: he has no card now, Google needs one. Not known yet: whether Ola asks for a card, the size of its free use (sources say 5 lakh or
      50 lakh a month) and how well it finds apartments in Junagadh. Check first with "Zanzarda Road", "Shantivan Apartment" and tell him honestly.
      A card is asked = stop, go on with the Free map plus a free search. He gets the steps for the account in simple Hinglish.
    - Google's terms: its search results may be shown only on a Google map. So every adapter brings its map AND its search together.
    - Check the terms of the free map and free search (tiles, searching while typing) before using them.

**G. Every role**
24. The arrow "back to top": no coloured strip, blur or fade beside or behind it, Light and Dark; only the arrow, the page shows through clearly.


### Owner, 25/12/2026: his test of 3.5a, second list

He sent 3 photos of his phone. It wins over points 2, 3 and 24 of the list above.
1. The card with "Missing: ...", Back and Next lay over the questions while scrolling. It stays at the end of the page, never comes up.
2. The fold "More information (not necessary)" goes away: "nobody would fill it in". The same cards, unchanged, are always open below the needed ones.
3. A draft can be deleted completely: a bin on its card on Home and in "My property", one question first. Then the member can start again.
4. The arrow "back to top" lay on a card. It has a place of its own, always: between the end of the page and the bottom bar.
5. The greeting follows the clock: Good morning, afternoon, evening, night, and "Late night". (At 2 at night it said "Good morning".)

Details left to Claude Code:
- Hours (the phone's clock): late night 0 - 5, morning 5 - 12, afternoon 12 - 17, evening 17 - 21, night 21 - 24. This wins over "the text stays 'Good
  evening' at night" (24/12/2026). The little sky keeps its own hours.
- Arrow: the only way never to lie on anything and to have no strip either is to stand after the end of the page. So it is seen at the end, not in the
  middle of a long page. The same on a computer.
- A deleted draft: its photos, video and papers leave the storage at once; the empty row stays in the database, marked as deleted, like every
  deleted property (3.2), and nobody sees it. A property that was sent keeps its files as before.

### Owner, 25/12/2026: 3.5a OK; lock screen, "Switch panel", three plans: APPROVED as advised (his "haan" of 25/12/2026)

3.5a (both lists) is tested and OK, locked. He wants one master prompt for the rest of the Customer panel (3.5b, 3.6 - 3.10, one after the other as in the
night of 25/12/2026), and with it what he approves below. He asked to discuss first, then said yes to all of our advice: points 1 and 2 = Phase 2.9, point 3 = Part 11 (features per plan: Part 10); Free is only for
customers, V5-22 stays for business roles.

1. **Lock instead of logout.** After 30 minutes without use Super Admin sees a lock screen and opens it with the authenticator code only. It would replace
   V5-24 / V5-26 "always logged out after 30 minutes". Our advice: yes, with these limits: the lock is on the server (while locked every request is refused,
   nothing of the page stays visible); 5 wrong codes = real logout; browser closed or 12 hours since the login = full login (email code + authenticator);
   "Log out" on the lock screen; no backup codes there; opening it counts as a new check in the change log. The same for staff.
2. **"Switch panel" for testing.** His idea: Super Admin opens Broker, Builder ... from Manage account and everything works for real, without 7 emails.
   Looked at in the code: a user has ONE role, and server guards, row-level security, device limit, demo, counts and the change log all use it; one phone
   = one account and one email = one account, so 7 roles need 7 of both today.
   - Not this: Super Admin's own account changes its role. His properties and agreements would belong to Super Admin, and one mistake in a check would give
     a broker screen admin power.
   - Advice: six real accounts made by the server and marked "test" (one per role, no email, no phone, nobody can log in to them from outside). A tap opens
     a separate session with only that role's rights, tied to his own login (it ends with it); banner "Testing as Broker" + "Back to Super Admin"; only
     Super Admin, never staff; authenticator code; change log. It opens only marked accounts, never a real member. Test properties are seen only by test
     accounts and do not count in the numbers; one tap empties them; the whole thing can be switched off at launch. Login and registration stay untouched.
   - The panels of Broker, Builder, Developer, Vendor and Staff are empty until their Parts; now it helps for Customer and from 3.9 on (owner and broker).
   - It is not "View as user" of the PDF (P1 Master Control, only looking, Part 10): that stays as planned.
3. **Three plans: Free, Normal, Premium.** The number of free properties can already be changed by Super Admin (Aangan control > Listings, 3.4).
   The PDF has plans with limits (properties, users, leads) for Builder, Broker and Developer in Part 11, and features per plan in Part 10.
   Advice: per role three plans in one table that Super Admin fills in (price, days, properties, photos, video minutes, staff, leads, which features). Build it
   in Part 11 with the payment, when the features exist. Never for money: approval, Verified / RERA, private data of others, and the fair turn of the
   brokers (V3-5; only the 2 "Featured" places are paid).
   Free is only for customers. Business roles: demo over = plan needed, listings hidden (V5-22 stays; his yes).

### Phase 3.5a, technical decisions (25/12/2026)

- Which questions are needed and which are extra stands in one place (`packages/validation`: `listingAsks`, `listingMissing`); the form, the line
  "Missing: ..." and the server read the same. Flat has its own form `FLAT` (floor is needed), house and bungalow stay `HOME`.
- Six steps for every kind (land and "other" five, they have no "About the property"): place, size and price, details, photos, check and send.
- A rented-out property put up again goes to Live without a review only when the database itself sees that nothing but rent and deposit changed since the
  approval: it keeps a fingerprint of the approved property and its files (`approved_look`, trigger `listings_decided`). Everything else = review.
  Sold = always review.
- "Sent, but no free place" is not a state of its own: the property stays a draft, the reason is worked out from the free places of that moment.
  So "You can send it now" appears by itself when a place opens.
- Video: the phone works out the sharpness from the length, so that 50 MB is enough; under a lowest limit it says honestly that the video cannot be made
  small enough. The minutes are checked by the phone and by the server.
- The answers of the first questions wait in the browser tab (`sessionStorage`) while "Change number" is open; they go away when the questions are done
  or the tab is closed. Another member never sees them.
- Why Back went one question too far: the page was drawn again while the same Back was still being told around, and the question then took it as its
  own. A Back now never touches work that was opened by it (`lib/unfinished.ts`, with a test).
- "Skip" had its own address on the server; it is gone. Who skipped before is asked once more.
- The city buttons are the first 8 of Super Admin's list; with more cities, typing narrows them.

### Phase 3.5, technical decisions (25/12/2026)

- Every kind of property has a form that decides its questions; two new forms: FARM (farm land) and ESTATE (industrial land). One place says which
  question belongs to which form and purpose (`packages/validation`: `listingDetails`, `listingMore`, `listingNotAsked`); website and server use it.
- "Godown" and "Industrial land" are new entries of the property list (the PDF names them: P5 Kharidna, P5 Industry). The migration adds them only if
  they are not there; nothing that exists is changed except that "Farm" gets its own form.
- On rent: homes, shop, office, factory, godown, industrial land and other. Plot, land and farm land are only sold (the PDF names no rent for them).
- "Rented" is the same state in the database as "Sold", with purpose RENT; the word on the screen follows the purpose.
- A rent listing needs a deposit (0 = none) and, for a home, at least one of Family / Bachelor / Company. The database refuses a sent one without deposit.
- Turning sell into rent (or back) clears price and deposit: a sale price is never shown as a rent.
- The survey number is encrypted like the address. Electricity load is in HP, the unit used on the bills of small factories.
- Kisan Mode is not a separate app: the same steps with the fewest questions and bigger buttons (56px, two in a line).
- Rent agreement, e-stamp, police verification (3.8) and a rent deal through a broker (3.9) stay in their phases.

### Phase 3.4, technical decisions (25/12/2026)

- Stored are only the decisions and their dates. "Expired" and "Hidden" are worked out from the dates at every question, so no job has to run at
  midnight and a sleeping free server forgets nothing (`apps/api/src/listings/listing-life.ts`: 60 / 15 / 3 / 7 days in one place).
- The database itself refuses that an owner makes his property Live or changes it (except the price) while it is Live (trigger `listings_decided`).
- A free place is taken under a lock per member, so two taps at once never get one place too many. Waiting and Live count; drafts, refused, sold
  and expired ones do not. A smaller number set by Super Admin takes nothing down.
- Change owner: only to a customer with an open account, with reason and authenticator code, in the change log.
- Super Admin's Listings page is opened from Home, Approvals, Search and Settings; the side menu stays as he approved it.
- The Listings card has no "Reported" box (reports: BUILT in 3.8), no Buy tab (with the brokers' side of requirements, Part 5); Sell / Rent tabs come when there are both.
- Live properties are not yet seen by buyers: search is 3.6, the public page Part 4. The "Sold" page of 30 days comes with them.

### Phase 3.3, technical decisions (25/12/2026)

- Photos, video and PDFs lie in one private bucket behind the S3 adapter (`apps/api/src/storage`), Supabase Storage now, any S3 storage later.
  Nobody opens the bucket itself: a file goes through our own address with a signed link that ends after 1 to 2 hours.
- Limits per property: 15 photos (20 MB each as sent), 1 video (1 minute, 50 MB), 3 PDFs (10 MB). 150 files per member in 24 hours.
  The free storage is 1 GB in all; a photo needs about 0.2 MB, so the videos fill it first.
- A photo is always made new by the server: 1600 and 480 dots, WebP, Aangan logo at the bottom right, GPS place and camera data gone.
- Video: the free server cannot recode one. The phone makes a big video smaller itself (720p) where the browser can; otherwise it goes as it is
  up to 50 MB. The server checks that it is an MP4 / MOV of one minute at most and wipes the place data in it.
- Virus scanner (V5-24): LEFT. It needs about 1 GB memory, the free server has half of it. Until the own server (Part 12): photos are made new,
  a video is checked for its form, a PDF that runs something or carries other files is refused, and PDFs are seen only by the owner and Aangan.
- PDFs (papers) are seen only by the owner and Aangan. The exact place on the map too; what others see comes with the public page (Part 4).
- Map: OpenStreetMap with Leaflet, free and without a key. The pin stands still, the map moves under it. "Open in Google Maps" is a plain link.
- A copy of a property takes the place on the map along, not the photos. Files can be changed only while the property is "Not finished".
- Checked live on 25/12/2026: `storage: ok`, so his keys work and our bucket was made. A real photo from a real login is his test (a robot
  cannot log in on staging).
- Storage away or keys missing: the server runs on, `/health/ready` says `storage: fail / off`, adding a file says "Cannot be saved now".

## Phase 3.2, technical decisions (25/12/2026)

- Table `listings`: one row from the first tap on. A draft may have gaps; the database itself refuses a sent one that is not complete,
  and an owner can only write "draft" or "sent" (Live, refused, sold come with Phase 3.4). Deleted by the owner = `deleted_at`, the row stays.
- Which questions are asked depends on the kind (home, shop / office, land, factory, other): column `form` of the property types. A type
  that Super Admin adds himself asks the general questions. Answers of another kind are emptied when it is sent (a plot with 3 BHK).
- Every answer is saved by itself (0.7 seconds after the last key, at each step, and when the page is left). So Back goes step by step
  without a question; only when saving failed (no network) leaving the page asks first.
- Only the kind, city, area, size, unit, price and (homes) BHK are needed. The city must be one of Super Admin's list; the area may be typed.
- Full address: encrypted like phone numbers, seen only by the owner and Aangan (V3-3, V3-4).
- A phone number (also with spaces or in Hindi / Gujarati digits), email or link in the area, description, school or hospital is refused
  while typing and by the server. The PDF allows "blocked or admin review": blocked is the safe one.
- "Edit" of a sent property takes it back (it asks first); it is checked again after sending. At most 20 unfinished ones per member.
- Two accounts merged: the properties go to the account that stays.
- "Available / under negotiation / sold" comes with Phase 3.4, because it means something only for a Live property. Photos: Phase 3.3.

### Phase 3.1, technical decisions (25/12/2026)

- Table `customer_profiles`, one row per customer: what they came for (one or more of Buyer, Seller, Rent, Farmer, Industry), the
  chosen mode and when the questions were answered or skipped. The database lets only the customer write it; Super Admin and staff
  with the right read it. The city stays in the account (one city, one place); a change of it goes into the change log.
- PDF P5 "aap kaun ho, shehar, phone": three questions, the fourth is "Where do you want to start?" (PDF example "Step 2 / 4"). City and
  phone come from the registration, so they are only confirmed. A phone change goes the approved way (Manage account).
- Back in the questions opens the question before and keeps every answer, so it does not ask. "Change" on Home: Back asks only when
  an answer was changed (rule "Back asks").
- BUY / SELL / RENT is remembered on the server, so phone and computer show the same. Lines whose feature comes in a later phase say
  "Coming soon" and are no link (CLAUDE.md section 18 point 3).
- `GET /lists/:kind` gives the shown entries of Super Admin's lists (cities, areas, categories) to every logged-in member, for forms.
- Super Admin > Members: the filter "Customer type" stands there only when the role Customer is chosen, so the approved screen is the same.

### Phase 2.8, technical decisions (25/12/2026)

- Notes: table `admin_notes`, only add; a ticked note keeps its row with `done_at` (nothing is deleted). The text is encrypted like phone
  numbers, and the database itself shows a row only to its writer, also not to another Super Admin. At most 100 open notes and 200 letters each.
- A day is a day in India (00:00 to 24:00), wherever the screen is. New members: every day up to 92 days, a longer range per month ("12/2026").
- The photo has From - To in the place of the "7 days / 30 days" switch, so the switch is gone; without a choice the last 7 days show.
- Days after today cannot be chosen in From - To. The calendar goes from 2026 to 2126, as in photo 3.
- The small card under a button is one component, `PopCard` (computer: under the button; phone: in the middle): scroll lock, Back and
  "Cancel this work?" are in it. Back asks only when something is typed or a new date is tapped.
- On a computer of 1200 - 1439px the dates of "New members" stand on a line of their own under the title: beside it there is no room.

## Raat ki chhoot 24/12/2026 (owner, ONLY this one night, only this chat)

Owner is asleep; his "haan" for this night covers Phase 2.3, 2.4, 2.5, 2.6 and of 2.7 ONLY the Search, in this order, in this one
chat. No "haan" and no new chat between the phases. From the morning message on, CLAUDE.md section 19 counts again (no new phase
without "haan") and section 14 point 5 (every phase in a new chat). His 10 rules:

1. The next phase starts only when the one before is complete: tests pass, all GitHub checks green, merged with
   `tools/merge-when-green.sh`, Live on Render + Vercel, staging browser test passes, Testing PDF + PROGRESS + OWNER-STATUS + guide +
   "Kya bana kya baaki" PDF updated.
2. His QA stays pending: nothing gets "[x]" without his OK; write "bana, owner ka test baaki".
3. Build only what is in the PDF, DECISIONS.md or CHANGES.md. A business question does not stop the work: take the safest way and
   write the question under "Subah poochna hai". No new feature of our own.
4. Screens he has said OK to: do not change their design or behaviour. New settings start so that the app works exactly as today.
5. Database: only add. Delete no old data, do not touch the members on staging, do not publish Terms, buy nothing.
6. An error not fixed in 2 tries, or a check that stays red: do not merge that phase, do not start the next, stop there and write why.
7. First an hourly scheduled task ("kaam adhoora hai to files dekh kar wahin se aage badho"). Delete it when everything is done or when
   stopped by rule 6.
8. Do not start the Dashboard of 2.7 or Part 3. He gives the dashboard photo.
9. When the chat gets summarised: first CLAUDE.md, PROGRESS.md, DECISIONS.md, CHANGES.md and these rules again, then go on from there.
10. Also a one-time scheduled task at 4:50 (India time) on 24/12/2026: "limit wapas aa gayi hai, ... wahin se aage badho".

Morning: ONE last message in simple Hinglish: which phases are complete, which one stopped and why; per phase what was built, test
link, 3-5 test steps; the "Subah poochna hai" questions with our advice; the PR number of each phase (to go back if needed); next job,
model, new chat or this one, what is needed from him.

Scheduled tasks made (24/12/2026, 01:15 IST): hourly `trig_01QYujQxkwXcFrqafHVsABsv`, one-time 4:50 `trig_019WDwGXuVNDq8k17mFNfQgm`.

Result (24/12/2026): all five done. 2.3 = PR #114, 2.4 = PR #115, 2.5 = PR #116, 2.6 = PR #117, 2.7 search = PR #118; each Live and
passed on staging; the owner's own test is open for all. Rule 1 was not kept to the letter once: the code of 2.6 was written locally
while 2.5 was still in its GitHub checks; its pull request was opened only after 2.5 was Live and had passed on staging. Both
scheduled tasks are deleted. This permission is over.

### Subah poochna hai (business questions of this night, with our advice)

**Phase 2.3 Demo**
1. "Limited access" in a demo and "read-only" after it (P1 Demo) are in the PDF, but V3-11 already fixes what a demo member sees and
   V5-22 says the ended demo goes to the plan screen. Built: V3-11 + V5-22, no switch. Advice: keep it so; decide again when the
   panels exist (Part 5 onwards).
2. An invite works also while Demo is OFF or starts "after my approval" (he made the code himself for these people). Advice: keep.
3. Somebody who had a demo before and comes with an invite still waits in Approvals (one person = one demo, V5-21). Advice: keep.

**Phase 2.4 Security**
4. Two-step login per role starts OFF for all five roles, as today. Advice: ON for Builder and Developer when they have real
   projects (Part 6 / 7), OFF for Customer.
5. The PDF has no word on taking a Super Admin away again. Built the safest way: another Super Admin can close his access (logged out
   at once, account and record stay) and open it again; nobody closes his own. Advice: keep.

**Phase 2.5 Staff**
6. The PDF lets "Super Admin / Admin" block for good, and also says staff never do it. Built the safest way: only Super Admin. Advice: keep.
7. The first rights of the 7 roles are filled in from the PDF (P7). "Look at a panel as the member" and "Open the document locker" are
   ticked in no role. Advice: keep; he ticks them himself for one trusted person if he ever needs it.
8. A member whose request is approved gets the number without an SMS code (no SMS provider yet), so the person who approves should call
   the new number first. Advice: keep until SMS is there.

**Phase 2.6 Categories and cities, RERA badge**
9. The areas (vistar) of Junagadh are empty: nothing made up. Advice: he sends the list in one message, or adds them himself.
10. RERA badge only for Builder and Developer (that is what the PDF names). Brokers can have a RERA number too. Advice: decide with the
   Broker panel (Part 5).
11. The same RERA number on a second account with a demo: only a red mark, the demo goes on, he decides. Advice: keep.
12. The city in registration stays free text as today; the list is used by the forms from Part 3 on. Advice: keep until the areas are in.

**Phase 2.7 Search**
13. The search box stands on Super Admin's Home, above the "dashboard is ready" card, because the PDF puts it on the dashboard. Its
   final place comes with his dashboard photo. Advice: on top of the dashboard; on a computer also in the header of every page.
14. Part of a phone number finds nothing (numbers are encrypted); all 10 digits are needed, as in Members. Advice: keep, it is safer.

### Phase 2.3 Demo: technical choices (24/12/2026)

- Rules live in `system_settings` under the key that existed; an old stored value still reads. Defaults = today's behaviour.
- Days: member (`users.demo_days_own`) > role > all roles. "Own days" are set by Super Admin's change or by an invite.
- "Apply to running demos" counts from each member's first demo day; never ends anyone at once (those keep their end), skips own
  days. The screen sends the number it showed; another number on the server = refused, look again.
- "Give again" only for an ended demo; a waiting member goes through Approvals. At most 365 days ahead. Ending or activating is
  written to the member's history (audit) with the reason.
- Paid conversion: there are no payments yet, so the real number "became Active after a demo" is shown; paid comes with Part 11.
- Reminders before the end of a demo are notifications: Part 10.
- Entry: a Super-Admin-only card "Aangan control" in Settings; the menu and the screens he OK'd stay as they are.
- CI: the browser tests of a pull request run as two jobs side by side (phone, desktop), each with its own database: faster, and the
  two sizes cannot disturb each other. The same tests as before.
- Invite codes: 10 letters and digits without look-alikes, the public check is rate-limited like the other public routes and says only role + days.

### Phase 2.4 Security, change log, second Super Admin: technical choices (24/12/2026)

- Device numbers: setting `security.device_limits`, 1 to 5. Customer = devices in all, business roles = so many phones and so many
  computers (as V5-23). Super Admin / staff fixed at 1 + 1. Nobody is logged out by a change; the next login brings it in line.
- Two-step login per role: the rule of Phase 1.10 (`security.two_factor_roles`) got its screen. Members logged in now stay so.
- Captcha provider, email provider, login method and login days switches are lines of Part 10 (25a-c), not built here.
- "Who changed what" shows changes, not logins ("kisne kya badla"). Each known action has a group and a list of facts that may leave
  the server; everything else in the stored details stays inside. Old emails never show. A new action does not compile without its place.
- `RolesGuard`: Super Admin / staff must be Active. Before, a locked Super Admin account was stopped only by the screen.
- A new Super Admin must have an email without any account (a role never changes). One plain refusal for used, reserved and throw-away
  emails. No invitation email: he tells the person himself.
- Changes of the team run one after the other and only for an Active Super Admin, so two of them cannot close each other at once.

### Phase 2.5 Staff, staff roles, phone number changes: technical choices (24/12/2026)

- A staff role = name + scope + list of rights (`staff_roles`), the list of possible rights is fixed in `packages/validation`
  (STAFF_RIGHTS). What staff may never do (P7) is not a right at all, so nobody can tick it.
- A right counts from the next request; the open panel hears it live. API: `@OrStaffWith(right)` on a Super Admin route opens it for
  staff with that right; every other admin route stays closed for staff. Staff read through the server, never with own database rights.
- Works now: `members.phone`. The other rights are saved and start with the staff panel (Part 9); the screen says so. Scope too: it
  needs things that are given to a person (tickets, leads).
- Team Lead is in the list (P7) although P1 names only six. The names of the PDF roles come from the language files and stay; own roles
  have one name. No "delete role" (not in the PDF): a role without people does nothing.
- Staff roles are a short setting, so that list has no page numbers; people and requests use the usual list.
- Phone change: only members who work with Aangan now (Active, Demo, Demo ended). If the new number belongs to another account the
  member is told nothing (no enumeration); the person who decides sees it and can only refuse. Full numbers only while it waits.
  The "paid" mark is the account state for now; the real one comes with payments (Part 11). A code to the new number comes with SMS.
- The number of open requests stands in Settings next to the row; a notification comes in Part 10.

### Phase 2.6 Categories and cities, RERA badge: technical choices (24/12/2026)

- One table `list_entries` for all lists (kind + parent), so a new list later is only a new kind. English is needed, Hindi / Gujarati
  may be empty (then English is shown). "Hataana" = hidden, never deleted: listings that use a name keep it.
- Start list: property types = the locked website plus the PDF; vendor types = P6; city = Junagadh. The search groups of the locked
  website (for example "Buy > Flat") are not touched.
- Changing a list needs no two-step code (no money, no access, can be turned back); it is in "Who changed what".
- RERA: only the form of the number is checked by the app; the state's site has no free official API, so a person checks it there.
  The old badge stays until a new number is approved. A number carries one badge at a time (lock on the number + check).
- One RERA = one demo (V5-21) = review flag `RERA_USED_DEMO`, like phone and device; nothing is blocked by itself.
- The member is not told when another account has the number (no enumeration); the person who decides sees a red line.
- Phone number changes and RERA numbers share one screen component (`RequestsScreen`) and one "who decides" helper (`deciders.ts`).

### Phase 2.7 Search: technical choices (24/12/2026)

- `SearchService` (abstract) is the only thing a screen's API asks; `PostgresSearch` answers now. Meilisearch / OpenSearch later = one
  more class. The search boxes of Members, Approvals, Demo and the change log use the same `search/member-search.ts` and work as before.
- Kinds now: members, team, invites, lists. Listings = one more kind in Part 3. Only Super Admin; staff get "Member search" in Part 9.
- It runs with the rights of the person who searches (row-level security); members come with the short email, never the phone.
- No new index: with 50,000 members one name search took 47 ms in the database, with row-level security on (measured locally). Look
  again at the load test at the end of Part 2 and in Part 12.
- One question for the numbers, one for the open tab: always the same number of database questions, whatever is found.

### Owner rule 24/12/2026: an invite link shows only its own role

- Registration with a working demo invite shows only the card of its role, already chosen; nobody can change it, the other four are not
  there. The two ticks go on as always. The clearing after 2 idle minutes keeps the role. Without an invite, or with one that is over:
  the normal registration with all five roles, as before.
- While the invite is asked for (page opened again) a grey line stands there, so the other roles never flash.
- Somebody who has an account gets nothing from an invite link ("Email has an account. Log in."), and no use of it is counted. Explained
  to the owner; stays as it is.

### Owner, 24/12/2026: OK for 2.3 to 2.7 (search), Settings order, new look of "Aangan control"

- He tested Phase 2.3, 2.4, 2.5, 2.6, the Search of 2.7 and the invite with one role himself and said OK: locked.
- Settings page of Super Admin, only places change. Computer: "Aangan control" in the left column (where the theme card was), the theme
  card where the control card was (right, under Legal). Phone: control, Legal, theme. The install card (only when the browser offers
  it) stands on a phone after the theme, above Log out. All other roles, staff too, keep the page of before.
- Computer side menu of Super Admin: "Settings" under Members. Phone menu and the menus of the other roles stay.
- Next, not started: a new look for every screen inside "Aangan control" (Demo, Phone number changes, RERA numbers, Categories and
  cities, Security, Staff, ...). He gives one photo for web and one for phone; building waits for them. Only the look, not the work.

### Owner, 24/12/2026: new design of "Aangan control" (his photos): built for the computer

- He sent two ZIPs, "android" and "web", 12 photos each. The 12 android photos are the same files as the 12 web photos (byte for
  byte, all of the computer). So the computer screens are built from the photos (`design-reference/superadmin-control/`); the phone
  screens stay exactly as they were until he sends photos of a phone. Told to him.
- He tested the computer screens himself and said OK (24/12/2026): locked.
- Screens in the photos: Demo (Members, Invites), Phone number changes, RERA numbers (Waiting / Decided), Categories and cities (3
  tabs), Staff (People, Roles), Super Admins. In the same style, without a photo of their own: Demo > Rules (inside the same card), the
  waiting lists with people in them, the areas of a city. No photo, so not touched: Security, Who changed what, the page of one staff
  role, Edit Terms & Privacy.
- Only the look: same buttons, dialogs, rights and answers of the API as before.

Technical choices:
- One component for all: `_admin/ControlTable.tsx` (card with tabs + main button, table, "nothing here", footer with `ListFooter`).
  Staff and Super Admins share `PeopleTable`.
- From 1200px wide (`useControlTable`); smaller screens keep the cards of before. Checked at 1200, 1280, 1536, 1920.
- The Action column is there only when a row has a button (as in the photos: decided phone numbers, used-up invites, only "You").
- Column widths = the share they have in the photo; the first column takes the rest. Two new text sizes in the tokens (10.5 and 13.5).
- In Hindi / Gujarati the first column of Categories is the name in that language; the other two languages are the columns.

### Owner rule 24/12/2026 (LOCKED): Claude Code designs every UI itself, he sends no more photos

- His words, in short: plain cards were built first, then he made screenshots and the UI was built again; that wastes his time. From
  now on, for every panel and every functionality, the UI for web and Android is designed by Claude Code itself, to fit the job of that
  screen (not the same UI everywhere), learned from everything he approved so far. Unsure: look back at the approved screens; still
  not clear: ask him one question.
- Standing rule with the list of what he likes: CLAUDE.md section 23.
- It replaces "he gives a photo" for the Super Admin dashboard (rules of 22 Dec and 24/12/2026) and for the phone screens of "Aangan
  control". Both still start only after his "haan".

### Owner, 24/12/2026: the phone design of "Aangan control" (his 16 photos), and the dashboard design comes from him

- He gave the phone design himself after all ("isi ke according kar do"): 16 photos in `design-reference/superadmin-control-phone/`
  (15 Dark, 1 Light). Built exactly from them; the computer (1200px and wider) stays as it is.
- He tested it on his phone and said OK (24/12/2026): locked.
- He also gives the design of the Super Admin dashboard (Phase 2.7) himself: do not start it before his design and his "haan". For
  every other screen section 23 of CLAUDE.md stays as it is.
- Without a photo, in the same style: waiting lists with people in them, the areas of a city, the cards of an invite, a phone
  request, a staff person, a Super Admin and a city, Demo > Rules (only its tabs are new). Not touched: Security, Edit Terms &
  Privacy, the page of one staff role, Who changed what (only its lines on a phone got their own spacing of Phase 2.4 back).
- Different from the photos on purpose: "Namoona data" is only the mark of a sample; the frame of the panel (header, bottom bar) is
  the locked one, with the order he chose on 23/12/2026 (Home, Approvals, Members), the photos show Members first. Told to him.

Technical choices:
- `_admin/ControlLines.tsx` (count + "Add" button, lines of one card, footer) and `_admin/InfoCard.tsx` (the card in the middle; the
  review card of Approvals uses it too, same look). Staff and Super Admins share `PersonLines`. `PersonCard` is deleted.
- A button in the card opens the same dialog as before; Cancel comes back to the card, done closes both.
- The note of an invite stands only in its card (no room in the photo). A badge with no room beside the name goes under it (360px).
- Tablets (900 to 1199px) get the same lines.
- Small fix found on the way (`OneLine`, all screens): with "reduce motion" on, the size of a one-line text was measured too early and
  went up and down for ever; now measured without a transition, again when a font comes late, and beside an icon it uses all the room.

### Owner rules 24/12/2026: bottom bar, open card, nothing hidden from Super Admin
- Bottom bar: his phone photos (Dark theme) show it about 30px above the end of the screen, the page scrolled by the same amount. It was
  `sticky`, so it stood at the end of the PAGE; the page was `100vh` high, which on Android is taller than what is visible. It could
  not be repeated in the test browser (Light and Dark are the same there), so the cause is worked out from the photos. Now it is
  `fixed` to the screen, with free room as high as the bar, and full-height pages use `100dvh`: the length of the page and the theme have
  no part in it any more.
- Open card: one hook `useScrollLock` counts the open cards (a question can open over a card); the scrollbar's width stays free on a
  computer, so nothing jumps. A unit test finds every component with a dialog.
- Nothing hidden from Super Admin: "shortened" ends for his role in every list (V5-33 had the short email). The API field is now `email`.
  Staff: Decided phone numbers stay shortened (they do not have to call any more). A member sees his own number shortened as before
  (V5-24). A broker's private data (Broker panel, not built yet) still has the Master Control switch of the PDF: ask the owner in that
  Part whether this rule replaces it.
- Google check: a failed provider check is repeated after 5 minutes instead of an hour.

### Owner, 24/12/2026: RERA "Give again" (he left the choice to Claude Code: build it if it is useful)

- Decision: built. A badge taken away by mistake comes back with one tap, the member does nothing. The other way stays too: the member
  sends the same (or a new) number and it is approved.
- Who: whoever may give and take the badge (Super Admin; staff with "Check RERA numbers"), with a fresh two-step code as for Approve.
- The button stands only on the member's newest line, when that is "Taken away": not when a newer number waits or has the badge, not for
  a closed account; refused when another account has the badge of this number.
- A new line is written; the old one keeps its reason (history is never changed). In "Who changed what" it is "RERA badge given". No
  database change.

### Owner, 24/12/2026: Phase 2.7, the Super Admin dashboard (his ZIP) and the new bottom bar

- His "haan" and his design: `design-reference/superadmin-dashboard/` (7 photos). Names and numbers are samples. His message wins over
  the note inside the ZIP.
- Built: greeting, search box, "To do today" (new accounts, RERA, phone changes, demos ending in 3 days; a kind with 0 is not shown;
  nothing at all = "All done for today"), 4 number cards, new members 7 / 30 days, members by role / city / demo, newest members, "Who
  changed what". Every card and line opens the right page with the right filter, or with that one item open.
- Bottom bar: his last words ask for the look of the photos for every role, user and screen, Plus included. This replaces the older bar
  of `Panel-UI-LOCKED` on a phone. Header and side menu are not changed. Every role keeps its own tabs.
- In the photos but not in the PDF, so NOT built (see "Suggestions"): "My notes", the calendar / week strip, the free From - To date
  range. In place of the range: 7 days / 30 days, as he wrote.
- Emails are shown in full (his rule of 24/12/2026), not with dots as in the photos.

**Technical choices**
- One question to the server for the page (`GET /admin/dashboard`), so it opens at once; a change anywhere refreshes it by the live
  line (`useRefresh`). "This week" = today and the 6 days before, India time, the same as on Members. The to-do list with pages is
  `/app/todo`.
- "To do today" shows the longest waiting first, then the demos by their end. A day or longer = orange.
- City of a member is free text until Part 3 uses the master list: cities are counted without looking at capitals; the 50 biggest come, the
  others are one line.
- Computer layout from 1200px, like the other pages of Super Admin; below it the phone layout.
- The chart starts at 0, so a small change does not look big.

### Owner, 24/12/2026: 4 changes after he saw the dashboard on his phone (these win over the photos)

- Greeting: the card from before (initials, "Good morning", name, role) is back on the phone Home of Super Admin, in place of the title
  "Dashboard" + one line. On a computer the greeting in the header was never changed.
- Bottom bar: higher (58 -> 68px), only icons, a small soft circle on the chosen tab. The names stay for screen readers. The whole
  height of the bar can be tapped; at 360px with the arrow every tab is still 44px wide or more.
- Back to top: beside the bar, so it never covers a card. Not in a row at the end of the page: then it could not be used halfway a
  long page (PDF Common p4).
- On a computer the strip of the arrow is blurred again as in the locked design (a build detail had switched the blur off).

### Owner, 24/12/2026: arrow above the bar, and the sky in the greeting card

- The arrow beside the bar (which made the bar narrower) was not what he meant. Now: the bar always keeps its full width; the arrow has its
  own row above it. The page fades out above that row and keeps free room for it at its end.
- Greeting card: a small moving picture at the right side, chosen by Claude Code at his wish: sunrise 5 - 12, high sun 12 - 17, sunset
  17 - 19, moon and stars 19 - 5 (the phone's clock), with small houses in front. The text stays "Good evening" at night ("Good night" is a
  goodbye). He likes it (24/12/2026): it stays.
- It is in the greeting card of every role (one component). Only CSS, no picture file, nothing to load; it stands still with "reduce motion".
- The greeting and the sky now follow the clock while the panel stays open (before: only at the moment of opening).

### Owner, 24/12/2026: "To do today" on a phone, and more movement in the greeting card

- "To do today", phone only (below 1200px), from his ZIP: one line per kind of work (`TodoCard`), so the card stays as high with 2,000 items as
  with 4. The table on a computer and the page `/app/todo` stay as they are. His photos show a real name: they are not in the repo.
- Late = waits a day (24 hours) or longer; a demo is never late. The server counts it: `todo.late` and `todo.oldest` per kind in the dashboard
  answer, no extra question; 13 ms with 2,000 open items among 20,000 members.
- Order: the kind with the oldest item first, demos last. Nothing late in a kind: "Oldest 5 hours" in grey. In "late" mode the pill
  gets an x, so it is clear that a second tap shows all.
- A line in "late" mode opens Approvals / RERA / Phone changes with `?late=1`. There an orange chip "Late only x" stands above the list (the same
  chip as the city on Members), else nobody would know why people are missing. Only on a phone; a computer ignores it.
- Greeting card, details left to Claude Code: a fifth part of the day, early morning 5 - 7 (low sun, mist, 2 birds). Morning 7 - 12: 3 birds fly
  through, are away for 4 seconds and come again. Afternoon: clouds that pass and a kite over the roofs. Evening: 2 birds fly home,
  the lamps go on one after the other. Night: 3 falling stars one after the other, five-pointed, with 3 lines behind them; the small stars are
  five-pointed too. Everything flies high in the card and behind the text.

### Owner, 24/12/2026: OK for the dashboard; Back in the middle of work asks; Reset to default

- He tested everything built so far himself (dashboard, bottom bar, greeting card, "To do today" on a phone) and said OK: locked.
- **Back in the middle of work** (rule in CLAUDE.md section 3), every role, now and later. He pressed Back by mistake at the
  authenticator code and the whole screen went away. Now Back asks "Cancel this work?"; No = the card and everything typed stay.
  - Asks: every card made with `DialogFrame`, Change email, Delete account; pages with changes not saved (Security, Demo rules, a staff
    role, Manage account: name / city and the two-step steps). Backup codes on the screen: Back does nothing, they are shown only once.
  - Always asks, also when nothing is typed yet: simple and the same everywhere. X, Cancel and Escape close at once, as before: they are
    pressed on purpose.
  - Terms / Privacy, writing a section: until now Back put the text into the draft without a word and left. Now it asks too ("Close without
    saving?"), like X there. The old automatic save is removed; "Save" puts it into the draft as always.
  - Unchanged, as he said: cards that only show (`InfoCard`, Terms / Privacy, menu, Plus sheet).
  - How: a website cannot forbid Back. While work is open it lies on 10 steps of its own in the browser history; a Back takes one and the
    question comes. Chrome skips steps made without a touch, and Android closes the app's top layer first (`CloseWatcher`): both are
    handled, tested with the browser's own Back (1, 4 and 9 times, down to 40 ms apart). When the work ends the steps are taken away, so one Back =
    one page again. Closing the tab or the app is not held.
- **Reset to default** where a starting value exists: Security > two-step login, Security > devices, Demo > Rules, and the 7 staff roles of the
  PDF. Own roles, lists (they have "Bring back") and Terms / Privacy (old versions, "Discard draft") have no default, so no button. No new
  API route: the reset is a normal save of the defaults the server gives, with the same code and change log. Running demos and
  logged-in members are not touched, as with every save there.

### Owner, 24/12/2026: OK for "Back asks" and "Reset to default"; his "haan" to both suggestions

- He tested both and said OK: locked. Then he asked for the two suggestions (rule in CLAUDE.md section 3), every role, now and later:
  1. **A card that only shows something: Back closes only that card**, without a question: member / request / list / invite cards, Terms and
     Privacy reader (login, registration), side menu and Plus sheet on a phone. This replaces "leave view cards as they are" of the same day.
     Not changed: the small profile menu and dropdowns (no card over the page).
  2. **Registration and login ask too.** Registration: from the first role or tick on, "Cancel registration?". Login: from the moment the
     code went out, "Stop logging in?" (words of the two-step card). Yes = the form is emptied and the page before opens; with no page
     before, the empty form stands there. Only an email typed, or nothing at all, stays a normal Back. While the code is being
     checked or the account is being made, Back does nothing.
- Also in the browser: "Cancel registration", "Back to website" and the other links work at once, without a question: pressed on purpose.
- How: the same hold as for work cards (`lib/unfinished.ts`), now with a way out to one fixed history entry, so quick Backs (tested to 40 ms
  apart) never land too far. A link inside an open card or menu first takes the hold away and then goes on; else every tap in the side menu
  would leave 10 steps in the history (Chrome keeps about 50).

### Render did not go Live with a merged version (24/12/2026)

- PR #143 (3ebabbc): Render took the commit, but 30 minutes later the old version still answered; the website build then stopped, as
  planned, so the old website and the old API went on together. The same image builds and starts in the nightly Docker job, so the
  code is not the cause; Render's own log can only be read by the owner.
- Result: PR #144 (140f0f8) went Live at once, API and website; staging 114 / 114. So probably a one-time failure at Render; its log was not read.
- Way out without the owner: a small commit under `apps/api` (Render deploys again, the website waits for it again). Never merge a
  docs-only PR in between: it does not change the API, so the new website would be built at once against the old API.

### Phase 10.1 Phone par notification, Notification Center, meri pasand: technical choices (30/12/2026)

- **Our own Web Push code** (`apps/api/src/news/web-push.ts`, node:crypto, RFC 8291 / 8292) in place of a package: about 100 lines, tested with the example of the RFC. An address is only taken from the four push companies of the
  browsers (allow-list), so the server never calls an address a user made up.
- **The key pair (VAPID) is made from `HASH_SECRET`** (HKDF): the owner has nothing to set on the server. If that secret ever changes, each phone registers again by itself at the next visit.
- **News is written only by the database** (`app_tell`, triggers), in the same step as what happened: no page and no service can forget it, and nobody can write news for somebody else. Who did it himself hears nothing; the same news twice in
  10 minutes is one. The worker sends it (queue in the table, `FOR UPDATE SKIP LOCKED`, more servers are fine).
- A phone hangs on a login: silent after a logout, a lock or "log out everywhere"; 30 days after a login that only ran out. Ten failures in a row = the address is dropped.
- News is kept 90 days. The push is sent also when the app is open. Reading or choosing is not in the change log (his own thing).
- While staff look at the screens of a member there is no bell.

### Phase 10.2 Saari khabrein, har role ki apni; har khabar ka on / off: technical choices (30/12/2026)

- All news is written by the database, in the same step as the thing itself (triggers of migration `20270214000000_news_events`); no service of a panel was changed. What only the clock brings (demo, expiry, reminders, late tickets) is
  asked every 2 minutes by the queue worker (`app_news_due`, only for the system, one server at a time); a mark (`once`) makes that each of them is told one time.
- News of the team goes only to active staff whose role has the right for that work; a test account never tells the real team, and the other way round.
- The switch of Super Admin is `news.off` in `platform_settings` and is read inside `app_tell`, so nothing can go around it. He may switch off account and agreement news too (the member can not).
- By day = 9 in the morning to 9 in the evening, India. Outside of it only what cannot wait: call / note / visit of a broker and tickets that get late.
- 10.1 linked an enquiry about the land of a developer to the wrong page; corrected here.

### Phase 10.3 Login aur OTP ki settings: technical choices (30/12/2026)

- One page for the five settings instead of three places (V5-25 / V5-26 said "Master Control > Security", V5-20 / V5-27 "Settings > Login aur OTP"): they belong together, one line each. API `admin/login` (`LoginSettingsService`), the settings themselves
  stay where they were built (Part 1).
- Before email, captcha or translation changes, the server asks the new company whether it takes our key (`checkKeys`); refused or no answer = nothing changes (`COMPANY_NO_ANSWER`). For the captcha the screen also makes him solve the real box
  of the new company once: that also proves the public key and the address of the website.
- Phone OTP has no switch of its own: "Phone" and "Both" of the login method are that switch. DLT template ID and "Test OTP" come with the SMS company (Phase 2, rule 12): no dead fields now. Keys are never typed into the panel (section 5).
- Second translation company = Microsoft Azure Translator (`AZURE_TRANSLATE_KEY`, `AZURE_TRANSLATE_REGION`), written from Microsoft's documents and tested with a stand-in: there is no key to try it for real. Our own limit of 450,000 letters a month
  counts for both together.
- `aangan extra` on the server does not ask for the keys of Google reCAPTCHA, Microsoft or an own email domain yet: the script is not changed without need (STRICT rule); it is added when he wants one of them.

### Phase 10.4 Nigrani, alert, seemayein aur band kiye connection: technical choices (30/12/2026)

- One page `/app/settings/watch` for lines 22, 23 and 30: an alert, the limit behind it and the connection to block belong together. API `admin/watch` (`src/watch`), tables `alerts`, `blocked_ips`, `api_use`: only the server writes them, only Super Admin reads them (row-level security).
- Limits of the login, codes, search, one member and one connection are settings now (`limits`), read by every server within 15 seconds; the Environment Variables stay as the starting value. Every limit has a lowest number, so nobody can close Aangan by mistake.
- A block counts for the connection as the provider gives it (IPv4 address; IPv6 the /64 of one home). The login routes stay open (10 a minute) and a logged-in Super Admin always gets through: rule 9, he can never lock himself out.
- Alerts are joined for 6 hours per kind and connection / member / service, sent at once as `WORK.ALERT` (cannot be read on the locked phone: only "Something unusual"), and kept 90 days; use is counted per day, member and route (never an ID or a search word), kept 30 days.
- "Data" = lists, details and papers a member opened, photos not counted: photos are what a page is made of.

### Phase 10.5 Suvidhayein aur panel ON / OFF: technical choices (30/12/2026)

- One list in `packages/validation` (`FEATURES`, `SITE_FEATURES`) says which pages belong to a feature; every route of a member's controller carries `@Feature(key)`, `@PanelPart()` or `@AlwaysOn()`, and a test fails for one that has no mark. The guard refuses it with `FEATURE_OFF`; the screen only shows what the server says (`off` in the session).
- "Plan" is demo or active until Part 11 has real plans. The staff panel has no switch: their rights do that job. Agreement types ON / OFF come with the agreement settings in 10.8.
- A visitor is refused the data of a switched-off website page. Somebody who is logged in still gets it, because his panel reads the same data (Search, Saved, Enquiries).
- Rules are never deleted, only ended (`feature_rules.ended_at`): history and going back in 10.6 use them. A trigger refuses a rule for Super Admin or staff.
- The page asks the server for every website page which ones are off, so a switch counts at once; when the API does not answer, nothing is off.
- The team of a builder follows the rules of the owner of the company.

### Phase 10.6 Emergency switch, tay samay, wapas jaana, settings ki file: technical choices (30/12/2026)

- Emergency switches live in one setting (`emergency`: name and since when), read by every server every 15 seconds and at once where it was changed; the check stands in front of every route (`rate-limit.ts`), so no route can forget it. Refused: `MAINTENANCE`, `READ_ONLY`, `SIGNUP_OFF`, `LISTING_OFF`, `GOOGLE_OFF`.
- "Close Aangan for a while" also closes the staff and the website; only a Super Admin session goes on. "Only looking": login, logout, reading and the news marks go on, every other change is refused for all but Super Admin. "No new properties" counts for new projects too.
- A switch with days counts in whole Indian days, both days included; among the same people it goes before the lasting one. Nothing is deleted when it ends.
- "Put it back" sets only what that one change touched; companies whose key is gone, and changes of members or agreements, cannot go back that way (`BACK_NOT_POSSIBLE`).
- The settings file holds no emergency switches, no companies (email, map, captcha, translation), no single members and no rules with days: used months later these would surprise him. A file is checked by the same rules as the screens; wrong = refused as a whole.
- Every POST route of Super Admin asks for the authenticator code and a reason, or stands in the reviewed list of `test/fresh-code.e2e.spec.ts`. New reasons: security, demo rules, listing numbers, map, Switch panel ON / OFF.

### Phase 10.7 Member jodna, badalna, band karna, 30 din me wapas: technical choices (30/12/2026)

- Closing keeps everything: `users.closed_at` and `status_before_close` are set by the database itself, whoever closes. "Open again" gives the old state back while 30 days run (strict: the server checks the time, not the screen). What was merged into another account stays there.
- "Delete for good" is never automatic (rule 11). `app_forget_member` runs only for a closed account whose 30 days are over: name, email, phone, photos, private book, diary and leads go; agreements, change log and consents stay without them. What had a demo stays known as a keyed hash, so a new account with the same email or number gets no second demo by itself.
- What others got from him stays theirs (an enquiry he sent, an agreement both signed), without his contact.
- Add a member: the checks of the registration are now one piece of code used by both (`auth/account-free.ts`). Terms are not ticked for him and the email is not marked verified: his first login does both.
- "View as user" is the look of Phase 9.6, now also for Super Admin, with his code and a reason; the staff route stays for staff only (a test found that he could use it without the code; closed).
- The copy of the data is read as the member, by the member, for 7 days after "Make ready"; nobody at Aangan opens it and no email carries it. One page that opens in every browser. Names and numbers of the other side are not in it.
- "Delete property" (`listings.taken_away_at`) is apart from the owner's own delete with Undo, so nobody else's list changes. Projects of builders are not in it: they are taken off the website from their own page, as before.
- New news for the owner of a property: taken away / back. The news to Super Admin about a delete request opens "Closed and deleted".

### Phase 10.8 Broker ka private data (switch) aur samjhauta ke niyam: technical choices (30/12/2026)

- Two locks for private data, the server and the database (rule 10). The database opens a private table only when a look is running that is marked private, was made by an active Super Admin, belongs to that broker, and the switch is on for him (`app_private_look`). Super Admin without such a look reads nothing, also not with a wrong query. Nothing can be written or deleted while looking.
- Switching off (or taking one broker off) ends a running look at once and for good: a trigger does it, so no screen can forget it.
- A private look is the look of 9.6 / 10.7 with one more mark; leads, chats and agreements of others stay shut in it as before. The diary as an Excel file stays shut: to look is not to take away.
- The switch is not in the settings file of 10.6: an old file must never open private data.
- `AgreementRulesService` is the one place that says how long, with which line, and whether a new one may be made; every kind of agreement asks it. "Off" is refused by the server too, not only hidden.
- A record keeps the line of the day of the yes. One that still waits shows the line of today.
- Aangan's line can be changed but never emptied (20 to 400 letters, all three languages): CLAUDE.md section 5.

### Phase 10.9 Aangan ki apni property: technical choices (30/12/2026)

- Aangan's own account is one row in `users` (`is_house`, made by the migration). Nobody can log in as it, change, close or delete it: the database refuses. It is no member: not counted, not in Members, not in the lists of brokers, no email goes to it.
- Super Admin works as it with the same door as "Switch panel" (a second session tied to his own login); so every rule of a broker (network, agreements, enquiries) counts without a second copy of the code. What a broker has besides (diary, customers, deals, friends, plan) is closed for it on the server.
- Real data, never test data: the wall between the two stays.
- "Saved" is a draft; "publish" goes Live at once because there is nobody else who checks Aangan. The team can still take it down from Listings; then it is in "Over".
- Each property of a bulk action stands for itself: one that is not possible does not stop the others.
- News for Aangan goes to every Super Admin and opens the right page.

### Phase 10.10 Review, mana shabd aur support ki settings: technical choices (30/12/2026)

- Banned words: one list (`app_settings`), checked on the server by the mark `PublicWords()` on each route that others read; a test names every such route. Text that was written before is checked again when it is sent for approval. A whole word counts, not a part of one; capitals, signs and Indian digits do not get around it.
- Not checked: private words between two people (enquiry, ticket, diary), because nobody else reads them.
- Own words of a rating: the state (waiting / shown / refused) is guarded by a database trigger; a member can only put it to "waiting". Shown only from 3 ratings on, without a name.
- Support rules: five settings, each with its own save, change log and default. A ticket keeps the time it was promised. The limit of staff (1 to 30 days) is kept by the database too.
- "Escalation" (P1): by itself after so many support hours; 0 = off from the start, so nothing changes until he sets it.
- The website keeps the approved line "Support: ..." as long as the hours are the first ones.

### Phase 10.11 Website, app ke shabd aur message khud badalna: technical choices (30/12/2026)

- One table `changed_texts` (area, key, language, text). No line = the words in our files, so a new version of Aangan still brings its own words, and "back" is a delete. Read for all, written only by Super Admin (row-level security).
- A changed text must have the same places to fill in ({n}), one line where one line was, and at most one and a half times the letters. The server looks at every one for messages; for the website and the panels, whose words stand in the website's own files, the website looks again before it shows it: what does not fit counts for nothing.
- The website asks for the changes every 15 seconds for all visitors together, waits at most 1.5 seconds, and shows Aangan's own words when the server does not answer.
- The authenticator code is asked, no reason: the new and the old words stand in the change log (`text.change`).
- Texts are always text, never HTML: they are escaped in the emails.
- Home of a vendor asked for properties that nobody asked him about, and for his whole shop only to know the badge; without both it needs half the time (it stood at the speed limit).
- Not here: Terms / Privacy (own page, consent), names of cities and categories ("Categories and cities"), help questions ("Help and notices").

### Phase 10.12 Naam, logo, rang aur app ka icon khud badalna: technical choices (30/12/2026)

- `brand_versions`: one line per publish, never changed or deleted (the database refuses it); the newest counts, "back" writes a new line. `brand_pictures`: the picture is made anew by our own server (PNG, no hidden data, limits on size and shape); one that no version uses goes away after a day.
- Nothing is changed in our files: null = ours, and a new version of the app brings its own words. The name is put into our own texts when they are shown (`renamed`), never into what members wrote, never into Terms / Privacy, never into agreement records.
- One colour is chosen; `brandColors` makes the shades for Light and Dark and keeps words readable (contrast 4.5). Too light is refused by the screen and by the server.
- The website asks for texts and brand together every 15 seconds for all visitors, waits at most 1.5 seconds, and shows our own look when the server does not answer. The offline page keeps the last look on the device.
- The public pictures stand under names of their own (`/api/v1/site/brand/...?v=version`), so a browser can keep them for a year and still sees a new one at once.
- Watermark: his own logo on a light plate, or only the house. Our name is not burnt into photos while another name is published. Old photos are not made again.
- Aangan's own account carries the published name, because it is shown as the owner of Aangan's own property; the database lets only Super Admin's role change it.
- The logo of the locked design is a mark plus the name in text; an own logo picture takes the place of both, at the same height.

### Phase 10.13 Offer, expo, seminar aur Featured: technical choices (31/12/2026)

- `site_events`: texts in three languages (all three are required), moments in UTC of days and hours in India; an offer counts whole days. Visitors get only shown ones that are not over (row-level security and the query); the page of a past one still opens for 30 days and says that it is over.
- `featured_spots`: exactly one of property / project, only one running spot for each (partial unique index), never deleted: stopping ends it. The start page takes only what visitors can open now, so Featured never opens anything that is not approved.
- Six at a time: with more, a fixed order of the day (hash of id and day) chooses, so all servers and visitors see the same ones and each has its turn. The answer of Home is kept as before.
- Links of an event: only a page of the website that is there, or https://. The photo is made anew by our server like every photo.
- What support hands on (9.x) is a ticket; Yes / No here answers and closes it, with the news to the owner. No new way for members to ask, and no price is shown: money, member buying and the two top broker places are Part 11.
- The names of the festival offers are texts to begin with, nothing happens by itself on a festival.
- Test: "Super Admin dashboard, no N+1" counted a request that also wrote "was here" once a minute; the count now comes after a first look. It also allows one fixed question more for a long list: the names in tickets of people without an account.

### Phase 10.14 Excel / PDF nikalna, dashboard ke card, poore Part 10 ki jaanch: technical choices (31/12/2026)

- "Download data": the server gives the rows (`POST admin/download`, Super Admin, reason + fresh code, one line in the change log with list, days and count, never the content); the file is made in the browser with the Excel writer that the diary already uses, the PDF with the printer of the device. So no file with members' data ever lies on the server, and no new package.
- At most 5,000 lines at once, counted before; every list is read with a fixed number of queries. Test accounts, drafts, private data of brokers, papers and codes are never in it.
- The dashboard asks nothing new: enquiries per day and the website card travel in the answer it had already. Income, plans and payments stay with Part 11.
- "Old versions off" is the Super Admin screen for the minimum version of V5-19: it stores the moment of the switch, and `/app/version-policy` gives the later one of that moment and `APP_MIN_BUILD`. The version that is live is never forced to refresh, so there is no refresh without end, whatever is switched. Before: a wrong `APP_BLOCKED_VERSIONS` could have done that; closed.
- Super Admin's own steps on a property use the routes that staff had since 9.7. Reason yes, code no: daily work, the same as Approve / Reject (list in `fresh-code.e2e.spec.ts`). Aangan's own property keeps its own page.
- Last look, Part 10 against the PDF (P1, V3-2, V3-10, V4-6, V4-9, V4-11, V5-19 to V5-27, common pages): everything is there except what needs money or a company: plans, payments, income, invoices, paid Featured / banner / events (Part 11); SMS / WhatsApp company, DLT and "Test OTP" (Phase 2); a separate address for the Super Admin panel, off-site backups and the restore test (Part 12).

### Phase 11.1 Plan, daam aur ginti: technical choices (31/12/2026)

- The 15 plans are 15 settings (`plans.<ROLE>.<TIER>`), like every other setting of Aangan control: 15 s cache, fresh code, reason, change log, "Put it back", "Reset to default", settings file. No new table for them.
- What a member bought is a row in `subscriptions` with the name, price, days and numbers of that day (`terms`): a later change of the plan never touches it. The database refuses to change or delete it; only the state and the days go on. When two accounts of one person become one, the plan goes along.
- The Free plan of a customer (first tier) is always there, costs nothing and has no end. Its two numbers are the same ones as in Settings > Listings (one place, seen from two pages).
- The plan that counts is the highest one that runs. A demo and an Active member without a plan have no limits, as before; photos 15 (shop 30) and the video minutes stay for them.
- Limits are checked on the server, where the thing is made: property and project when it is sent or goes Live again, team when somebody is invited, photos and video when the file starts. The screen only shows them.
- New customers of a month: enquiries through Aangan in one calendar month of India. The database itself puts one too many on "waits" and gives no name, phone or words of it to anybody of the company; the clock of the server opens them, oldest first, on the 1st or as soon as the plan allows more, and then they are "New" again.
- "Plans and prices" stands in Settings > Aangan control, not in the side menu: his menu keeps its order of 28/12/2026.

### Phase 11.2 Kis plan me kaunsi suvidha: technical choices (31/12/2026)

- `PLAN_FEATURES` (packages/validation) = what a plan of each role can have or not; it is a part of `FEATURES` of 10.5. What is never for money is in no list, so no tick can take it away.
- The ticks are one more field of the plan (`features`) and are written into what was bought (`subscriptions.terms`). A purchase without that field (before 11.2) has everything. The free plan of a customer is read from its setting and counts at once, also on open screens.
- One question for all: `FeaturesService.lookOf`. Order: a switch for this member; a switch that is off for his state, his role or everybody (it keeps its look: soon, lock, hidden); then the ticks of his plan ("Locked"). So "On" for a role opens no plan that lacks it, but "On" for one member does. The switches keep only demo / active and got no second place for the three plans: a plan is ticked in one place.
- The plan is read with the login on every request (one indexed lookup), so a new plan counts at the next tap. A team has the plan of its company. A demo, an Active member without a plan and the account of Aangan have no ticks.
- The locked page asks `GET /my-plan/choices` (plans of his own role that can be chosen now) and names the plans that have it. Somebody of a team reads that the owner of the company chooses.
- The five test accounts with a plan got the ticks of their smallest plan (migration `20270227000000_plan_features`, only `is_test` rows).

### Phase 11.3 Payment ki settings: technical choices (31/12/2026)

- `apps/api/src/payments`: `PaymentSettingsService` (method and UPI ID, two settings of `SuperAdminSetting`), `PaymentKeysService` (keys) and one `PaymentAdapter` for each company. UPI needs no adapter to be checked: its link and QR code are made by `upiLink` (validation) and `qrOf`.
- Keys: table `payment_keys`, one row for a company and mode, every value encrypted with the key of the server (AES-GCM, its own purpose for each field). Only the server itself reads the table (row-level security), nobody deletes from it, and the database refuses a value that is not
  encrypted. The screen gets only a hint ("rzp_live_8••••Qa"). Change log: which company and mode, and the hint.
- Before keys are kept the company is asked something harmless with them (Razorpay: one order of the list; Cashfree: an order that does not exist). Refused = not kept. A test key can never be saved as a live one: the key itself says it.
- New keys = "not tested". A company can only be chosen when the Rs 1 test payment went through with exactly these keys (`tested_at`; 11.6 sets it). Until 11.6 the button is off and the screen says so.
- "Reason": the locked screen asks only for the authenticator code, so these changes have no reason; the record says from what to what. "Put it back" works for method and UPI ID, never for keys. None of it is in the settings file.
- The QR code of the preview is a real one of the ID in the field, made by the server (no new package in the website). The picture of the phone is always light, as in the locked file.
- Addresses, headers and fields of the companies come from their own SDKs (razorpay 2.9.9, cashfree-pg 6.0.6), read, not installed.
- Payment opens for real members only when the sample ID is gone or a company is live; 11.4 asks `PaymentSettingsService` for that.

### Phase 11.4 Member plan leta hai, UPI se: technical choices (31/12/2026)

- Table `payments`: one row = one bill = one payment, for everything Aangan sells (`kind` PLAN, later FEATURED, BANNER, EVENT). Number from a sequence in the database (INV-…, test accounts TEST-…). The amount is copied from the plan on the server, in whole paise; name,
  days, numbers and features of that day go with it (`item`), so a later change of the plan changes no bill.
- The database itself keeps the rules: which state may follow which (NEW > WAITING | PAID | CANCELLED; WAITING > PAID | REFUSED | EXPIRED; EXPIRED > PAID | REFUSED; REFUSED > PAID; PAID and CANCELLED never change), nothing else of a sent bill can be changed, no delete, one UTR once
  (a refused one is free again), one open bill for a plan for each member, test accounts apart. Members read only their own; only the server writes.
- Choosing the same plan again gives the same open bill; another plan closes the open one. A bill that waits blocks a new one.
- UTR = 12 digits, not all the same (`isUtr`, shared). At the UTR a `subscriptions` row PROVISIONAL (24 hours) starts and a member in or after his demo is Active. After 24 hours without a look (`BillClock`, every minute, safe with more servers) the plan is OFF, the member is
  what he was before, the payment is EXPIRED and can still be found right by Super Admin (11.5).
- When it starts: at once over nothing or a smaller plan, else after the last day of the same or a bigger one (`plan-days.ts`).
- Screenshot: optional, made small in the browser, checked and cleaned like every photo (`TicketFilesService`), private; the replaced one is deleted from the storage.
- Real members can pay only with his own UPI ID; test accounts always (rule 10). The house account never.
- Screens: `/app/plan` (plans beside each other on a computer, one at a time on a phone) and `/app/plan/<bill>` (the phone picture of the locked payment screen as a page; the QR code on white also in Dark; "Pay with a UPI app" only on a phone). New live event `payments`.
- The texts of the plans and payments are panel texts (`PANEL_TEXTS`): the public pages do not load them. A new test fails when a part of the language files that no public page uses is not on that list.
- Super Admin > Plans shows the orange strip with the way to Payment settings while the sample ID stands there.

### Phase 11.5 "Payment mila / Nahi mila": technical choices (31/12/2026)

- Third tab "UPI check" of Settings > Payment (the locked file has this part), because he looks at his UPI ID and at the payments in one place. What waits stands on top, the oldest first; below it what was decided in the last 7 days. The whole record with search and
  bills comes in 11.7, and with it the right of the Finance Manager (`finance.view`) to press the same two buttons.
- No authenticator code for the two buttons (he presses them many times a day, the login has two steps and locks itself); every tap asks once more with amount and UTR, and stands in the change log.
- "Payment received" gives all bought days from the hour the plan began for 24 hours (or from now, when it had stopped). Days left of a smaller plan go on after it. "Not received" stops the plan at once, the member is what he was before and reads the reason.
  Both can still be put right: a refused or late payment can be "Found after all"; "received" is final (no refund flow in the PDF).
- "More than 2 not received" (V5-18) counts since the last payment that was found; then the UTR only waits. Late ones (nobody looked) do not count: that is not the member's fault.
- One decision only: the row is locked, two taps or two devices at the same second give one result, the second reads "already decided". The rules of the states stay in the database.
- News: a new UTR to Super Admin at once, found / not found / 24 hours over to the member, and once a day (9:00 AM to 8:00 PM, only when the oldest waits 3 hours) "payments wait". No amount and no name in a message on the lock screen.
- Website check after 11.5 was red once (two page tests, `net::ERR_ABORTED`): the test opened an address in the moment the page stepped back over its own history marks. Only the test was wrong; `staging.spec.ts` now waits for that step before every address.
- "To do today" has the kind "Payments". Payments of test accounts are only behind the button "Test accounts" and in no number.

### Phase 11.6 Razorpay and Cashfree: technical choices (31/12/2026)

- **The page of the company ("payment link"), not its script inside our page.** So no outside script runs in Aangan (the strict CSP stays), card data never touches us, and both companies work the same way: open a page, ask how it stands, shut it. Only an address of the
  company itself is ever opened (rzp.io, razorpay.com, cashfree.com, https).
- **Nobody is believed, the company is asked.** The browser that comes back, a message of the company and our own clock are only a reason to ask it with our keys; only "paid", the whole amount and INR settles a bill. So a forged "paid", a replayed message or messages in
  the wrong order can open nothing, and a lost message is no harm: the clock asks every minute in the first hour, then every 10 minutes, and after the page was shut four times a day for 3 days.
- **Messages** (`POST /api/v1/payment-messages/razorpay | cashfree`): open route, the signature over the untouched body is the key (Razorpay HMAC-SHA256 hex with its webhook secret; Cashfree base64 over time + body, at most 5 minutes old). Each signature is heard once
  (table `payment_messages`, only a keyed hash, 30 days).
- **Once:** the row of the member is locked, NEW or CANCELLED -> PAID happens one time in one transaction with the plan. A bill whose page was shut in the same second in which he paid still becomes PAID: his money is not lost.
- **Another plan while a page is open:** the old page is shut at the company first; does the company not answer, nothing new is opened. One bill always gets the same page, also when an answer got lost (our own bill ID is the reference there).
- **Test / Live apart, in the database too:** test money only for test accounts, live only for real members. A test account pays through UPI as before when no test keys are tested.
- **"Rs 1 test payment"** = a real page of Rs 1 with the kept keys, 1 hour; only when it is paid the company can be chosen; new keys need a new test. It is no bill and counts nowhere. Authenticator code, change log.
- The addresses and names of fields come from the companies' own SDKs (razorpay-node, cashfree-pg 2023-08-01). **No real payment was tried: there is no account yet**; the Rs 1 test is the first real proof, and without it nothing can be switched on.

### Phase 11.7 Bills and payments: technical choices (31/12/2026)

- **The bill is the payment.** One bill = one payment, so it is no second table that could say something else: `billPaper` puts it together from the row that can never be changed. It exists only when the money is there (PAID). A number, once given, stays.
- **The name on the bill is the one of that day** (`payments.payer_name`, `payer_firm`, written by the database when the bill is made). A later change of the name does not change an old bill, and the bill stays readable after an account is deleted for good, like an agreement.
- **No GST line, no "tax invoice"** until he gives his number (rule 15).
- **Print or PDF** is the printer of the browser with only the sheet on the paper, as on the project summary: no PDF program on the server, and it works on every phone.
- **Finance Manager** = the ready right "See payments and bills" (`finance.view`). What he sees comes through row-level security: payments and plans only for reading, never those of test accounts. Saying received / not received goes through the same service as for Super Admin.
  The method, the keys, plans and prices stay on routes of Super Admin only. A member of the team without "See members" gets the name on the payment, not the member's page.
- **One menu, one page:** "Payments" has the UPI check inside ("To check"); the same check stays in Settings > Payment, where he knows it from 11.5.
- **A UTR in a search box** is sent as it is (12 digits); before, a number that long was cut to a phone number.

### Phase 11.8 Demo over, plan over, reminder, renew and upgrade: technical choices (01/01/2027)

- **One state for both:** demo over and plan over are the same state in the database (`DEMO_EXPIRED`); what the member reads comes from his last plan ("Your demo has ended" / "Your plan is over"). For Super Admin the state is called "Expired". So everything that hides a closed
  business account (listings, directory, brokers list, shop) works for both, and comes back by itself with the payment.
- **The database does it** (`accounts_due()`), every minute through the clock, one account at a time and under the same lock as a payment: a payment and the closing can never pass each other. A plan is closed once (`subscriptions.over_at`), so an account that Super Admin opens by
  hand afterwards stays open. Every open device of the member, and of the team of a company, hears it at once (live events).
- **Closed on the server too:** every route of a role refuses a member whose panel is closed. Open stay: plan, bills, help, tickets, news, his own account and data, and agreements he has (read, say no, end, mark). A new yes or new terms need an open panel.
- **Reminders** go through the same clock of the news as those of the demo: two days, one day and "over", each once, only between 9 and 20 o'clock. No reminder when the next plan is bought already, or a payment is looked at.
- **Renew and upgrade** need no rule of their own: what begins when is `startOf` of 11.4, and the page says it before he pays ("starts at once" / "starts on ... after your plan").
- **The last three days** of a plan show in the same place as the days of the demo.
- **Three more test accounts** (customer and vendor whose plan ends in 2 days, broker whose plan is over); "Add test properties" sets their last days anew, "Empty" gives every test account its first plan or demo back.

### Phase 11.9 Paid places: technical choices (01/01/2027)

- **Six places** (`PAID_PLACES`): PROPERTY, PROJECT, SHOP, BROKER, BANNER, EVENT. One bill service for plans and places: the same page, UPI check, gateway, list and bill; a place has its own row (`featured_spots`, `site_banners`, `site_events`) that the payment moves on. The database
  decides what begins when, under the same lock as a plan.
- **First Aangan's yes, then the money**, for a banner and an event: both show words and a photo of a member on the public website. A property, a project, a shop and a broker were looked at already, so they can be paid at once.
- **Two places on top** of the shops and of the brokers (V4-8). When more have paid they take turns; the fair turn of all others is as it was (V3-5). Also near a property and in "Sell through a broker". Always with the word "Featured".
- **24 hours** like a plan: the place runs from the UTR on; "Not received" stops it at once. New days begin after the ones that are paid.
- **Prices** are one setting with a default for each place, reason, authenticator code, change log and "Reset to default". A bill keeps the price of its day.
- **A bill says when it is not possible any more** (sold, hidden, all places taken): then nobody is asked to pay.
- **Test and real never meet:** the ads and places of test accounts are seen only by test accounts and under "Test accounts" of Super Admin.
- **Where:** the page "Promote" in the menu of the five roles (of a company only the owner); Super Admin: "Plans and prices" > "Paid places", and "Featured" > "Ads".

### Dashboard: later cards (design ready, build with the feature, never earlier, no empty or "Coming soon" card)

Where: `Dashboard.tsx` (order of the cards), `DashParts.tsx` (`DashCard`, `Seg`, `ViewAll`, `FootLink`), `TODO_KINDS` for a new kind of
work. A new card is one more row; nothing else has to move.

| Card | Part | Design |
|---|---|---|
| Listings: "To do today" kind (new listing), BUILT 25/12/2026 | 3 | computer: one more tab "Listings", work icon = house, button "Review" (photo 1); phone: one more line "New listings" |
| Listings card, BUILT 25/12/2026, Reported in 3.8, without Buy | 3 (rest with 4 and 5) | photo 1 / 5: between the 3 middle cards and "Newest members"; tabs All / Sell / Rent / Buy; 4 coloured boxes Live (green), Waiting for approval (orange), Expired (grey), Reported (red); By type (bars), Top areas (numbered lines + "Other areas"), Newest listings (picture square, price, state). Phone: 2 x 2 boxes, then tabs Newest / By type / Top areas |
| Complaints and tickets: "To do today" kinds, BUILT 29/12/2026 (9.11) | 9 / 10 | one more tab each, same line |
| Leads, BUILT 31/12/2026 (10.14: "Enquiries") | 10 | a card like "New members": number, 7 / 30 days, line |
| Income, plans, payments | 11 | a number card in the first row (then 2 rows of 4 on a computer) + a line chart card; "Payment received?" as a to-do kind (BUILT 31/12/2026, 11.5) |
| Banners, events, BUILT 31/12/2026 (10.14: "On the website now", also how many are Featured) | 10 | a small list card like "Who changed what" |

## Suggestions (not approved, do not build)


- (none new on 24/12/2026: RERA "Give again" was approved and built, see above)

- (23/12/2026) Email to the member when the Super Admin resets his two-step login, and when a login uses a backup code
  ("Not you? Lock"). Not in the PDF; waiting for the owner.


