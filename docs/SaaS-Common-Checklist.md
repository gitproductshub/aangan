# SaaS Common Checklist (for any new product)

Version 1, 19/12/2026 (last change 29/12/2026). Learned while building Aangan. Kept up to date: every time a new common rule is added in
Aangan, it is added here too (CLAUDE.md section 22).

## Owner ke liye (kaise use karein)

- Yeh checklist kisi ek product ki nahi hai. Isme sirf woh cheezein hain jo har SaaS product me chahiye: suraksha,
  login, form ki jaanch, speed, testing, deploy, backup, aur aapke saath kaam karne ka tareeka.
- Naya product banana ho to: is file (SaaS-Common-Checklist.md) ko naye project me `docs/` folder me daalo, aur Claude
  Code ko pehle message me likho: "docs/SaaS-Common-Checklist.md padho aur har phase me iske hisaab se kaam karo.
  Product ka functionality PDF yeh hai: ...".
- Product ke features (kya banana hai) aapki apni functionality PDF me honge. Yeh checklist batati hai ki har feature
  KAISE banana hai.

## Instructions for Claude Code

- Treat every item below as a default rule for the whole project, in every phase, not as an end-of-project task.
- The product's own spec and the owner's dated decisions win over this checklist when they conflict. Write the reason
  for any deviation in DECISIONS.md.
- Copy the rules that fit into the new project's CLAUDE.md in the first session, adapted to the product (names, roles,
  providers). Put product-specific values (limits, days, prices) in settings, never hard-coded.
- Do not build features that are not in the product spec. Useful ideas go under "Suggestions (not approved)".

---

## 1. Working with a non-technical owner

- [ ] Talk in the owner's language, short and simple. Never ask technical questions; decide them yourself and write
  the reason in DECISIONS.md. Ask only business decisions, in one or two lines, recommendation first.
- [ ] Ask only when: a key / account is needed, a feature is not in the spec, or something deletes data, costs money
  or touches live data. Everything else: do it end to end without asking for "OK" in the middle.
- [ ] Do only what the owner asked. Extra things he did not ask for (pictures in his documents, new sections, new
  files) only after his yes; in doubt, ask first in one line.
- [ ] Keys and passwords: never in chat, code or git. Give exact click-by-click steps and say where to paste them (the
  hosting "Environment Variables" page).
- [ ] Work in small phases. Commit after every working step. If an error is not fixed in 2 tries: go back to the last
  working commit, make the task smaller, tell the owner in one line.
- [ ] At the end of a phase send only: the test link + 3 to 5 simple test steps + the Testing PDF.
- [ ] Never start a new phase or job without the owner's yes. The last message of every job says: the next job, which
  model + effort, new chat or this one, and what is needed from the owner.
- [ ] Keep these files current: PROGRESS.md (weighted % per part; a feature is done only when tests pass AND the owner
  said OK), OWNER-STATUS.md (plain-language status page linked at the top of README), DECISIONS.md, CHANGES.md
  (dated log; owner rules win over the spec), one Testing PDF per phase, and one living functionality guide PDF
  (every feature: what it is, how it works, what to check; in words only, no screenshots unless the owner asks).
- [ ] Start a new chat for every phase (and when the chat gets long), never in the middle of a phase; first make sure
  every file above is committed and merged.

## 2. Architecture

- [ ] Three layers in the frontend: design tokens (one file) -> components -> screens. No business rule in the
  frontend; the server decides everything.
- [ ] Backend API versioned (`/api/v1`), stateless (sessions, rate limits, caches in a database or Redis, never in
  process memory), each feature its own module. A background worker is the same code run as a separate process.
- [ ] Every outside provider behind one service with adapters, switchable from the admin panel with 2FA confirm and a
  change log: payments, email / SMS / WhatsApp, captcha, file storage (S3-compatible), search. A new provider later =
  one new adapter, no screen change.
- [ ] A free quota of a provider is guarded by our own counter (count before sending, stop below the limit), so it never costs money.
- [ ] Automatic translation: only new lines are sent, reviewed words stay; the source text is saved even when the service is down; names,
  emails and links are never translated; a read-only preview of every language before publishing.
- [ ] Same code runs on a managed database (for example Supabase) and on plain PostgreSQL in Docker on your own server,
  with no code change. Use the managed service only as "PostgreSQL + S3 storage"; no vendor auth, realtime or edge
  functions in app code. Dockerfile from day one.
- [ ] Separate dev, staging and live: separate databases, keys and test data. Live data never in testing.

## 3. Login and sessions

- [ ] Passwordless: Google login + email one-time code. Phone / SMS code through the same messaging adapter when the
  owner switches it on. Login method (email / phone / both) is an admin setting.
- [ ] Admin and staff accounts always have 2FA (authenticator app) and, after 30 idle minutes, a lock (next lines). Other roles: 2FA per
  role is an admin switch; when off, a member may switch it on himself.
- [ ] Idle lock instead of idle logout: decided on the server from the time of the last use (no flag that can be forgotten); every
  route refuses while locked, except unlock and log out; the page is taken away, not covered. Only the authenticator code
  opens it, 5 wrong codes or 12 hours since the login = full login.
- [ ] To try every role: marked test accounts opened by the owner's own login (tied to it, ends with it), never a changed role and
  never a real member's account; a bar on every screen says so; test and real data are kept apart by the database.
- [ ] Idle logout counts only a person (tap, key, scroll, coming back). Requests an open screen sends by itself (polling,
  live refresh) are marked and never renew the session; reading / typing without requests is reported as use.
- [ ] 2FA recovery from day one: 10 one-time backup codes shown once at setup (stored only hashed, Copy button, save as PDF / TXT made in the browser, "I have saved
  them" before going on), "New backup codes" (old ones die) and "Change phone" (old phone keeps working until the new one is
  confirmed). A backup code opens the login only: big admin changes still ask for the authenticator. Wrong backup codes count
  in the same lockout as wrong app codes. Admin reset of a member's 2FA: reason + his own fresh 2FA + audit log + all
  devices of the member logged out.
- [ ] Admin account tools: log out one / all devices of a member, give back or free a reserved old email, close a duplicate
  account (same role, one way, keeps a link to the account that stays), bulk actions with one reason that skip and
  count the members they cannot change. All with an audit entry.
- [ ] Suspend and block are two different things: suspend = for a number of days (or until opened), opens by itself, the member
  sees until when; block = only the admin opens it. Bulk actions show how many each button changes, and always include the
  way back ("Open again").
- [ ] No wrong screen for a moment between two login steps: record the titles frame by frame in an E2E test.
- [ ] Session cookie: httpOnly + Secure + SameSite, a new session ID on every login (no session fixation), stored
  hashed on the server. "Remember me" = sliding session of N days (N is an admin setting, never hard-coded); not
  ticked = ends when the browser closes (max 1 day).
- [ ] Device limits per role (for example 1 phone + 1 computer). A new device logs the old one out and emails the
  member a "Not you? Lock" link; the link opens a page with a button (mail scanners must not lock accounts by
  opening the link). "Log out of all devices" in Settings.
- [ ] Every compare of a code or token is timing-safe. Codes and tokens are stored only as keyed hashes.
- [ ] Never tell whether an email or phone has an account before that email / phone is proven (no enumeration).
  Normal refusals (no account, wrong code, wait) are soft answers (HTTP 200 + `refused: true`) so the browser
  console shows no red line.
- [ ] Back / Cancel in the middle of a login step asks "Stop logging in?" first.

## 4. One-time codes (OTP)

- [ ] 6 digits only, valid 5 minutes, at least 30 seconds between two sends to one address.
- [ ] After "Send code" the address field is locked; only a "Change email" / "Change number" link opens it again (the typed
  text stays). A code works only for the address it was sent to. Code not sent = the field opens by itself.
- [ ] "Change email" without a real change never sends another code: Send stays off while the address is the same (compare it
  normalised), the first code stays good; only "Resend" sends again.
- [ ] Settings (how the app looks) and Manage account (profile, email, devices, 2FA, data, delete) are two pages. The owner /
  admin account never shows Delete account, and the server refuses it.
- [ ] Every page except Home has a visible back arrow beside its title, from the one page frame (never built per page): to the page before, asks when
  work is not saved, and never out of the app when the page was opened from a link.
- [ ] Several marked test accounts per role and one button that adds ready test data of every state; real users never see them, no number counts them.
- [ ] Back button: inside the app it goes screen by screen; on the last screen it asks "Log out?" and never shows the login page
  to someone who is logged in. The login page opens the app when a session is alive. Test it with the browser's own Back
  button too: a robot's Back does not follow the browser's rule of skipping history entries.
- [ ] Holding Back: test it after a Google (redirect) login, with 1 to 12 quick presses, with the question already open, and
  before the first touch. One extra history entry is not enough; never add entries inside `popstate`; use a CloseWatcher on
  Android.
- [ ] Public pages opened from inside the app (Terms, Privacy) lead a logged-in user back to the dashboard, not the website.
- [ ] Per address per hour: email about 10, SMS about 5. Count only codes never typed in correctly.
- [ ] 5 wrong tries = 15 minutes locked. All limits are checked on the server.
- [ ] Code email: one email template per purpose with its own colour (login, sign-up, delete account in red with a
  warning, new device), the code in the subject line, the code alone in a box, on ONE line on every phone, as one
  unbroken number so a long press selects all of it. No "double tap to copy" hint (email apps allow no copy button).

## 5. Bots and captcha

- [ ] Captcha service with adapters (for example Cloudflare Turnstile on, Google reCAPTCHA kept as an off backup),
  admin switch with 2FA confirm. On login, sign-up and public forms.
- [ ] The captcha box is as wide as the card. Every button that needs it stays disabled until it says Success, and
  again when the token expires. Load failure = clear one-line message + "Check again".
- [ ] Automated tests use the provider's official test keys (real widget, real server check), staging uses real keys.

## 6. Forms and validation

- [ ] One shared validation schema package used by the frontend AND the backend. The backend never trusts the
  frontend; the request pipe rejects unknown fields (no mass assignment).
- [ ] Submit stays disabled until required fields are filled and right. A short hint under a wrong field after the
  user leaves it, in every language. Spaces trimmed, max lengths everywhere.
- [ ] Email: any real address, disposable domains refused (say only "use another email", never "temporary email is
  blocked"), Gmail dots / plus normalised for uniqueness.
- [ ] Phone (India example): +91 then exactly 10 digits, first digit 6-9, only digits can be typed.
- [ ] A half-filled login / sign-up form clears itself after 2 minutes idle (not while a code is on its way).
- [ ] A finished step moves on by itself, never while the user is still typing.
- [ ] Every error message is ONE line on a 360px phone and on desktop, in every language; an automated test checks it.

## 7. Authorization (who may see what)

- [ ] Deny by default: every API needs login + role + "this data is his" check. A test fails CI when a new route is
  open without being on a reviewed public list with a reason.
- [ ] Database row-level security as a second wall: the app connects as a restricted role; every table has policies;
  a test proves one member cannot read, change or create another member's rows.
- [ ] Guess-proof IDs (UUID). Changing an ID in a request never opens another person's data (IDOR test).
- [ ] Responses are whitelisted: only needed fields, never another person's phone / email / hash / internal ID.
- [ ] A role x API permission matrix test that grows with every panel.
- [ ] Staff never see private data that the spec reserves for the owner of that data; admin access to it only behind
  an explicit switch with reason + 2FA + audit.

## 8. Personal data and privacy (India DPDP Act 2023 / GDPR style)

- [ ] Sensitive fields (phone, documents, private notes, keys) encrypted in the database; lookups by keyed hash.
- [ ] Consent record (who, when, which version of Terms / Privacy), append-only. Changed terms = ask again.
- [ ] Legal texts are data, not code: the admin edits them in every language as a draft, previews, publishes with a fresh 2FA check.
  Published versions are append-only and stay readable; the consent record points to the exact version. The version a person saw
  goes with the request; an older one is refused and asked again.
- [ ] Automated tests on staging never publish or change such global texts; local tests that do run alone, after all others.
- [ ] Data download request and account delete in Settings. Delete = account closed at once, all devices logged out,
  request to admin; data removed later after a restore window (for example soft delete + 30 days), then personal
  data erased; records the law needs (invoices, agreements, audit log) stay.
- [ ] One email = one account for ever: an email an account changed away from stays reserved for that account; only
  an admin can free it. A deleted or locked account keeps its email and phone until the final delete.
- [ ] Free-trial abuse: remember phone, normalised email and device as keyed hashes (no foreign key, survives account
  deletion); a match = no automatic trial, flagged to admin.
- [ ] Photos: strip GPS location. Private files: signed, expiring links. Uploads: type + size limits + virus scan.
  Judge a file by its content, never by its name or type. Re-encode every photo on the server (hidden data gone, one size).
  Storage behind one adapter; keys missing or wrong = the app runs on and says so in the health check.
- [ ] Breach plan: emergency switch, rollback, tell users; notify within 72 hours where the law asks.

## 9. Web security

- [ ] Strict Content Security Policy with a fresh nonce per request + `strict-dynamic`; only the needed outside
  scripts (captcha, Google). No inline script without the nonce; static files (offline page, service worker) get
  their own fixed CSP. Note: a service worker's CSP also rules the worker's own fetches (give it `connect-src 'self'`).
- [ ] Security headers: HSTS, frame-ancestors none, nosniff, Referrer-Policy, Permissions-Policy, COOP same-origin.
- [ ] CORS only for your own website origins.
- [ ] The server never fetches a URL a user typed (no SSRF). Incoming webhooks only with a verified signature.
- [ ] Payments: signature check, idempotency, replay protection; the app only charges for its own services.
- [ ] Private data of one user: a row-level policy with that user alone (no "or admin"); writes answer only with an id, because answers kept for idempotency are readable; nothing of it in errors or logs; test every other role first.

## 10. Abuse and rate limits

- [ ] Per-account / per-email limits are the real limits; per-IP limits are loose (thousands of mobile users share one
  IP behind carrier NAT).
- [ ] Daily limits for creating content and contacting people; no "download everything" anywhere; alert the admin on
  bulk scraping or many failed logins from one place.
- [ ] Rate-limit counters in Redis when there is more than one server.

## 11. Errors, logs and audit

- [ ] One central error handler: users see a plain message in their language + an error ID; never a stack trace, SQL
  or file path.
- [ ] Every request gets a request ID (returned as `X-Request-Id`), used in logs, audit and error reports.
- [ ] Structured JSON logs (request ID, user ID, route, status, time), never personal data, keys or codes (scrub
  emails, phones, tokens, 6-digit codes automatically). Kept about 30 days.
- [ ] Audit log separate and append-only (database triggers): one writer function, personal keys refused, every
  admin / staff change written automatically.
- [ ] Error alerts (for example Sentry) on API and website, with personal data scrubbed before sending; only active
  when its key is set.

## 12. Reliability

- [ ] Every write API takes an `Idempotency-Key` (a repeat gets the first answer back; a CI test lists the routes
  that are exempt and why).
- [ ] Every outside call has a timeout and at most one safe retry, only on temporary failures (network, 429, 5xx).
- [ ] When an outside service is down, the rest of the app keeps working with a plain message.
- [ ] Startup check: the server checks every required environment variable (missing, and wrong where the provider can
  tell); a problem fails the deploy and the log names the setting, never its value.
- [ ] Health endpoints (`/health`, `/health/ready` with version, database and provider state); provider keys
  checked hourly (a failed check again after 5 minutes) with an admin alert.

## 13. Database

- [ ] Every migration runs on plain PostgreSQL AND on the managed database; managed-only roles inside an `IF EXISTS`
  check. CI runs all database tests on both kinds on every PR.
- [ ] Migrations run statement by statement: do not rely on temporary tables or one transaction across statements.
- [ ] Indexes in the same migration as the query. Cursor pagination on every list (no offset). A query-count test
  fails CI on N+1.
- [ ] Connection pooling; heavy read-only queries marked for a read replica; a partition plan for big tables (logs,
  notifications, audit, leads).
- [ ] No data-changing migration on live without the owner's OK.

## 14. Speed

- [ ] Target: first load 1-2 seconds on 4G, every next screen under 0.5 seconds.
- [ ] CI speed budget that blocks the merge: phone page test on slow 4G + slow CPU (FCP, LCP, TBT, CLS, total size,
  own JS size) and an API p95 test.
- [ ] Public pages cached at the CDN with tag-based clean-up; images WebP / AVIF from S3 storage + CDN; maps and heavy
  parts loaded lazily.
- [ ] Optimistic updates in dashboards (server confirms, rollback on error).
- [ ] Search behind one SearchService (database full-text first; a search engine later = a new adapter).

## 15. Screens and UI

- [ ] Locked designs are copied exactly (colours, fonts, spacing, radius, shadows, texts). New screens use the same
  tokens and components; their screenshots go in the Testing PDF.
- [ ] One date format in the whole product (DD/MM/YYYY, digits only, same in every language), from one shared function; a test
  fails when a screen formats a date itself. The database and API keep ISO dates.
- [ ] Screenshots at 390px, 360px and 1280px, light and dark, compared with the design after every screen.
- [ ] Before a new screen think: who uses it, what job do they do here, what matters most; then choose card, table, form
  or chart. Never one layout copied everywhere. On a phone only the necessary information, the rest on tap.
- [ ] Design every new screen yourself, computer and phone, finished the first time: learn from the screens the owner already
  approved and keep a written list of what he likes. No plain "for now" version, no waiting for his pictures; really
  unsure = one question with 2 choices.
- [ ] Every list has page numbers and a records-per-page choice from one shared component; fixed choices, never "All";
  the server checks the limit; the choice is remembered per user; a new filter or count starts at page 1.
- [ ] A panel's dashboard is built last, when its data exists: real numbers only, no card for an unbuilt feature.
- [ ] All texts in language files; light and dark theme everywhere.
- [ ] While a card, question, sheet or drawer is open the page behind it never scrolls; it scrolls again when the last one is closed.
  One shared hook that counts the open ones; a test fails for a dialog without it.
- [ ] Back in the middle of work never loses it: a card with work in it, or a page with unsaved changes, asks "Cancel this work?" (No = go
  on with everything typed, Yes = only that card closes). A half-filled sign-up and a login
  whose code is on its way ask too. Back on a view-only card, a side menu or a bottom sheet closes only that, never the page. One shared hook in the shared dialog; a test fails for a
  dialog without it. Test with the browser's own Back, slow and fast, and with Android's Back, not only with a robot's.
- [ ] Every admin setting with a starting value has "Reset to default": it shows what goes back to what before saving, uses the same
  confirmation and change log as a save, and takes the defaults from one place on the server.
- [ ] A phone's bottom bar is fixed to the screen (not sticky at the end of the page); full-height pages use `100dvh`, not only
  `100vh`. Check a page with almost no content, light and dark.
- [ ] Every input built with the shared field component: on focus the whole rounded border takes the brand colour;
  autofill keeps the theme colours.
- [ ] Small necessary fixes are fine without asking (focus, loading state, clear errors, 44px tap areas); new
  features or flows need the owner first.
- [ ] No 404 for unfinished pages: the link is off or the page says "Coming soon". Favicon present.
- [ ] The main item of the product (listing, product, ticket ...) has ONE card and ONE page component for the public site and every logged-in area; an area adds only its own parts through slots. A test compares both in the browser.
- [ ] The short message at the bottom (toast) is always one line, on a small phone and in every language: short texts, letters a little smaller before anything is cut, only a person's name may be cut.

## 16. App (PWA) and live updates

- [ ] Installable PWA (manifest, icons, install prompt). The service worker caches only files that never change and
  the offline page; never private pages or API answers.
- [ ] Updates arrive silently (never ask users to reinstall or clear cache); a minimum-version check and a switch to
  block a bad version; zero-downtime deploy with one-click rollback.
- [ ] Live sync: important events (logout everywhere, lock, role change, plan expiry) reach every open device at once
  (SSE or WebSocket + Redis pub/sub); until then poll every 30 seconds and on focus.
- [ ] The installed app starts at an address of its own (`/start`) that decides on the server what opens (public site or logged-in area), without a login page in between and without a flash.

## 17. Testing

- [ ] Everything real from day one: real OAuth app, real email service, real database and storage. No mock or fake
  data in the product.
- [ ] Unit tests, API tests against a real database (both kinds), browser tests (Playwright) for the 10-15 most
  important flows at phone and desktop size on every PR; the full suite nightly.
- [ ] After every deploy: a browser test on the staging link (phone + desktop): every flow of the phase, all API calls
  right, no console error from our own code.
- [ ] Layout tests use the longest value a field can have (a time like "23/12/2026, 10:48 PM"), never "now": else a table that is too wide shows only at some hours of the day.
- [ ] A test never counts on what other tests left in the shared database: it looks only at its own rows, also when a list is longer than one page.
- [ ] Flaky test: 1 automatic retry, then quarantine with a dated note; never quarantine a test that fails because the
  product is broken.

## 18. CI/CD and git

- [ ] Fast checks on every push (lint + dead-code check, typecheck, unit tests, build) in parallel, under 8 minutes;
  every job has a 15-minute timeout; docs-only changes skip tests.
- [ ] Security scans in parallel: secret scanning (gitleaks), Semgrep, CodeQL, dependency audit; Dependabot weekly in
  one grouped PR, LTS versions only.
- [ ] A search pattern (regular expression) that reads text of a user has a limit for every repeated part (`{1,64}`, not `+`), so that a long line of one sign cannot slow the server down.
- [ ] One work branch at a time; merge to main only through a pull request when EVERY check is green (use a script
  that waits for all checks, three green polls in a row); delete the branch after the merge. Branch protection on.
- [ ] After every merge look at main too (checks on main, the deploy, the last nightly test), with a script. Red = find
  out why and fix it before the next job, and tell the owner without being asked.
- [ ] Documents-only commits do not redeploy the web. Compare with the version that is LIVE, never with the commit
  before, or code whose deploy failed stays behind. A skipped build may still count in the host's daily limit.
- [ ] Deploy API first, then web; the web build waits for the new API version (with a maximum wait and a clear
  failure). Check the live version on the health endpoint before saying "done".
- [ ] Dead code check (knip) before every phase ends; remove unused code and packages.
- [ ] No AI model names in commits, PRs or code.

## 19. Secrets, accounts and email domain

- [ ] Secrets only in the hosting environment settings; test and live keys separate; rotate keys every 90 days.
- [ ] The owner turns on 2FA on every account (GitHub, Google, hosting, database, domain, email) with step-by-step
  help.
- [ ] Live email from your own domain (no-reply@...) with SPF, DKIM and DMARC. On hosts that block ports 587 / 465,
  use the provider's port 2525.

## 20. Backups and operations

- [ ] Daily encrypted backups stored elsewhere, kept 30 days; a restore test every month.
- [ ] A "Report a security problem" page; staff access removed the moment staff leave.
- [ ] Load test at the end of every part; a bigger one before launch. Any 5xx in it is a bug to find, not noise.
- [ ] A request that finds all database connections taken waits (about 10 s); the default of the database library (often 2 s) turns a short queue into errors. Test it.
- [ ] Public pages carry only their own texts and code; a test follows the imports and fails when a page takes texts of the logged-in area.
- [ ] Launch: own server (for example a VPS with Docker), CDN / firewall in front, only needed ports, SSH key only,
  automatic security updates, OWASP ZAP scan on staging.

## 21. Done checklist (before telling the owner "done")

- [ ] The new version is live on API and web (health endpoint shows it).
- [ ] Browser test on the staging link passes (phone + desktop), no console errors.
- [ ] No 404 anywhere; favicon present.
- [ ] Screenshots (phone + desktop, light + dark) in the Testing PDF.
- [ ] Merged only through the all-green merge script, and main is green after the merge.
- [ ] PROGRESS / OWNER-STATUS / CHANGES / DECISIONS / functionality guide updated.
- [ ] Only then one message to the owner: link + 3-5 test steps.
