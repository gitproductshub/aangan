# CLAUDE.md: Aangan project rules (read this first, every session)

Aangan is a real-estate platform for Junagadh (first city): a public website + 7 panels
(Super Admin, Builder, Developer, Broker, Customer, Vendor, Support/Staff), one PWA for web and Android.

## 0. Who you are talking to
- The owner is NOT technical. Talk to him in simple Hinglish in Roman letters (no Devanagari), short.
- Never ask him technical questions (framework, library, database, folder names, versions).
  Decide technical things yourself, following this file and the PDF. Write the reason in DECISIONS.md.
- Ask him only business decisions, in one or two plain lines, with your recommendation first.
- When he answers yes/no questions, keep your reply short.

## 1. Source of truth
1. `docs/Aangan-Panels-aur-Functionality-v5.pdf` = the full functionality spec. Version 5 pages win over
   Version 4, which win over Version 3. Do not build anything that is not in it.
2. `docs/Aangan-Client-Samajh-Hindi.pdf` = the same product in client language (use it for wording).
3. `design-reference/` = the LOCKED UI (see section 3).
4. `DECISIONS.md` = approved decisions made after the PDF. They win over the PDF.
5. `CHANGES.md` owner-rule entries (dated, "Owner rule") also win over the PDF (owner rule 15 Dec 2026, section 16).
- Anything you think is useful but is not in these files: do NOT build it. Write it under
  "Suggestions (not approved)" in DECISIONS.md and tell the owner in one line. Build only after he says yes.
- Phase 2 (do NOT build now): WhatsApp-bot property listing. MSG91 / SMS / WhatsApp OTP: build only the
  adapter architecture (PDF point 20); do not connect any provider until the owner says so.

## 2. Model and effort (ask only when a change is really needed; owner rule 15 Dec 2026, see section 12)
- Opus + High: architecture, database design, security, payments, agreement system, big refactors, hard bugs.
- Sonnet + Medium: normal screens, APIs, forms, tests, most daily work.
- Haiku + Low: tiny text/colour fixes, renaming, updating PROGRESS.md.
- If the current model/effort is fine, do NOT ask to switch in the middle of a job.
- Credits (owner rule 16 Dec): easy work (docs, small fixes) on low effort / the cheaper model; high effort and the
  bigger model only for hard work. When recommending the model for the next chat, pick the cheapest that fits.
- Only when a different model is really needed, write one line:
  "Is kaam ke liye <model> + <effort> sahi rahega. Switch karke 'ready' likho." and wait for "ready".

## 3. UI is LOCKED (0.1% change not allowed)
- `design-reference/Panel-UI-LOCKED.dc.html` = all panel screens (login, register, dashboard shell, settings,
  terms) for phone and web. `design-reference/Website-LOCKED.dc.html` = public website (phone < 900px, web >= 900px).
  `design-reference/SuperAdmin-Payment-Settings.html` = approved Super Admin payment screen.
  `design-reference/superadmin-members/` = Super Admin > Members, 4 photos (V5-33, 22 Dec 2026). Names and numbers in
  the photos are samples; the app shows real data.
  `design-reference/superadmin-approvals/` = Super Admin > Approvals, 4 photos (22 Dec 2026), web and phone.
  `design-reference/superadmin-control/` = the screens of "Aangan control", 12 photos (24/12/2026), computer only (1200px and
  wider, `ControlTable`). `design-reference/superadmin-control-phone/` = the same screens on a phone, 16 photos (24/12/2026),
  below 1200px (`ControlLines` + `InfoCard`): lines of one card, a tap opens a card in the middle with the facts and buttons.
  `design-reference/superadmin-dashboard/` = the Super Admin dashboard, 7 photos (24/12/2026), web and phone. Notes, calendar strip and
  free date range: his yes of 25/12/2026, Phase 2.8 builds them from these photos; the Listings card comes with Phase 3.4; on a phone Home of every role starts with the greeting card: see DECISIONS.md "Dashboard: later cards".
  "To do today" on a phone (his 4 photos of 24/12/2026, which show a real name and are never committed) = `TodoCard`: one line of 66px per KIND of
  work, never one per person, no tabs, no "View all"; an orange "18 late" pill (late = a day or longer, a demo never). It wins over photo 5.
  Members on a phone: all members as lines in ONE card, like the Approvals photo; on web Action = View / Review + a
  round arrow (no 3-dot menu). The email under the name (side menu, profile menu) is always ONE line, however long.
- These are HTML/CSS sources (the `<x-dc>` template + inline styles + a script with data). Copy colours, fonts
  (Plus Jakarta Sans + Noto Sans Devanagari/Gujarati), spacing, radius, shadows, texts and layouts exactly.
- Screens that are not in the locked files: Claude Code designs them itself, web AND phone, finished the first time
  (section 23, LOCKED). Same design system (tokens and components); screenshots go in the Testing PDF.
- Every new screen that is not in the locked files (owner rule 22 Dec, V5-34): as clean and premium as Members, but
  never the same layout copied everywhere. First think: which role is it for, what job do they do here, what is the most
  important information; then choose card, table, form or chart. On a phone a card shows only the necessary information,
  the rest on tap; what can be tapped must look tappable; role and city always separate and clear.
- Records per page (owner rule 22 Dec, V5-35): every list / table in a panel uses the one component `ListFooter` (web:
  right side of the page-number line; phone: below the page numbers) with the list hook `useList` and, in the API,
  `readListPage`. Super Admin / Staff 10 / 20 / 50 / 100; Broker / Builder / Developer / Vendor / Customer 10 / 20 / 50;
  start 20; never "All"; the server checks the limit too. The choice is remembered per user; a new count, filter or search
  starts at page 1. The page numbers are always shown, exactly in the middle, also with only one page (owner, 22 Dec). Public website: no choice, always 20. "Broker se becho": 10, then "Aur dekho".
- After building any screen: take screenshots at 390px, 360px and desktop (1280px), compare with the locked
  design, fix every difference. Put the screenshots in the Testing PDF.
- Never change the UI of a finished screen unless the owner asks. Change only what he asks, nothing extra.
- All text in language files (en / hi / gu). Light and dark theme.
- Terms / Privacy (owner rule 23/12/2026): for every section Super Admin first chooses the way. "Automatic" = he writes only English;
  Hindi and Gujarati come by themselves (`TranslationService`, adapter, only within the free amount). "I write all three myself" =
  English, Hindi and Gujarati by hand, so it always works, also when the translator has ended; his own words are never translated
  over. The preview shows all three to read. Publish asks: all members agree again (default) or small fix, do not ask again.
- Dates (owner rule 22/12/2026): every date is written DD/MM/YYYY, like 17/12/2026, never a month name, the same in en / hi /
  gu: all screens of the website and the 7 panels, emails, SMS, invoices, exports, Terms / Privacy, and everything for the
  owner (OWNER-STATUS, PROGRESS, CHANGES, guides, Testing PDF, chat). In code only `dateText` / `timeText` from
  `apps/web/src/lib/date.ts` (test `lib/date.spec.ts` enforces it). "Today" / "Yesterday" and "2 days" stay. Time (owner rule 28/12/2026): always 12 hours with AM / PM, "6:03 PM", never 24 hours. Only
  file names keep YYYY-MM-DD (no "/" allowed there). This wins over dates in the locked photos and files.
- Settings and Manage account are two pages (owner rule 23/12/2026), the same for every role: `/app/settings` = theme, text
  size, language, install, Terms / Privacy, Log out. `/app/account` = profile, email change, devices, two-step login, data
  request, Delete account (never for Super Admin and staff; the server refuses it too). New options go to the right one.
- Back button (owner rule 23/12/2026), every role, web and Android app: Back goes screen by screen; on the last panel screen
  it asks "Log out?" (one short line; No = stay, Yes = log out), never the login card, Google or the website. Quick Backs, or
  Back while the question is open, change nothing. `BackGuard` in `AppGate` does it for every panel screen; /login opens the
  panel when already logged in. After any change to it run `e2e/tests/back-button.ui.spec.ts` (the browser's own Back: a
  robot's Back hides such bugs).
- Arrow beside the title (owner rule 25/12/2026, every role, everything built so far AND later): every panel page except Home has the round
  arrow (36px to see, 44px to tap: owner, 28/12/2026) left of its title, phone and computer: `BackArrow`, already in `Shell`, so a new page or panel gets it by itself. It goes to the page
  before; unsaved work asks first; the first page of a visit goes to the page it belongs to (`parentOf` in `lib/page-before.ts`: a new address
  whose parent is not simply the part before the last "/" is added there). Never build a "back" link of your own into a page (`back-arrow.spec.ts`).
- Open card = page behind stands still (owner rule 24/12/2026, whole platform, everything built so far AND later): while any
  card, question, sheet or drawer is open the screen behind it never scrolls; only a long card scrolls inside itself. When the
  last one is closed the page scrolls again, from the same place. Every component with `aria-modal` calls
  `useScrollLock()` (`apps/web/src/lib/useScrollLock.ts`; test `lib/scroll-lock.spec.ts` fails for one that does not).
- Back in the middle of work asks first (owner rule 24/12/2026, every role, everything built so far AND later): while a card in which
  work is done is open (reason, authenticator code, demo, add / edit, change email, delete ...), Back never leaves the screen and never
  loses the work: it asks "Cancel this work?" (No = go on, everything typed stays; Yes = only that card closes). The same on a page
  with changes that are not saved (Yes = back to the page before). The same in a half-filled registration
  ("Cancel registration?") and in the login card once a code went out ("Stop logging in?"): Yes = empty form, page before.
  A card that only shows something (member card, Terms reader, side menu, Plus sheet): Back closes only that card, no question,
  the page stays (owner, second rule of 24/12/2026): `useBackCloses(on, close)`; nothing may be typed in such a card.
  How: `useUnfinished` (`apps/web/src/lib/unfinished.ts`); `DialogFrame` has it already, so build work cards with it. Before leaving
  such a page by code, `await endUnfinished()` (links do it by themselves). A page outside the panel renders `UnfinishedGuard` itself.
  `lib/unfinished.spec.tsx` fails for a new `aria-modal` component that does neither. After a change to it run
  `e2e/tests/unfinished.spec.ts`, `back-cards.spec.ts` and the real Back test (above).
- Forms with many questions (owner, 25/12/2026, from Phase 3.5a): one subject per small card with a question as its heading, plain words, red star =
  needed, everything else open below without a star (never behind a fold, his word of 25/12/2026: else nobody fills it in), a "?" with help for this
  step. The card with "Missing: ...", Back and Next stands at the END of the page; it never sticks to the screen and never lies over a question.
- Delete with Undo and empty lists (Common p4, built in Phase 3.10, every panel): a member's own delete asks once, then the message has "Undo" (`useToast(text, undo)`;
  the server can take it back); an empty list has one line and the big button for what to do now (`EmptyState`, `Nothing` with `action`).
- Reset to default (owner rule 24/12/2026): every setting of "Aangan control" that has a starting value shows `ResetLine`
  (`_admin/ResetToDefault.tsx`) under its Save: "These are the default settings." or the button "Reset to default", which first lists
  what goes back to what, then authenticator code + change log like any save. The server gives the defaults (one place in the code,
  never typed in the frontend). Every new setting in a later Part gets it too.
- Side menu (owner rule 28/12/2026): the side menu (computer) and the drawer (phone) have every built page of the role, in his order, only what this member may open: one list, `lib/panel-menu.ts`. A page of a later Part goes in there
  in the same phase (`panel-menu.spec.ts` fails otherwise). Long menus scroll inside; "Back to Aangan website" and "Log out" always stay in sight. The bottom bar is gone while the phone's keyboard is open (`lib/keyboard.ts`).
- Banner (owner rule 28/12/2026): the ads on top of the public Home come only from Super Admin > Banner (`AdBanner`, `_admin/BannersScreen`); without one only "Advertise your property here". Never a sample ad. Money for it: Part 11.
- Bottom bar (owner, 24/12/2026, new look the same day): on a phone EVERY role and EVERY page has the floating bar of
  `design-reference/superadmin-dashboard` (Shell.tsx `.bnav`): rounded, see-through, 68px high, 14px from the sides and the end of the screen, ONLY icons
  (no names under them; the name is the `aria-label`), the chosen tab in a small soft circle, the Plus as a turned square inside the bar.
  The bar never moves or changes its width. Back to top (owner, 25/12/2026, wins over older words): a row of its own AFTER the end of
  the page and above the bar, at the right, web and phone; it never lies on anything, no strip, blur or fade (`BackToTop` in Shell, only on a long page). Each role keeps its own tabs. It always stands at the end
  of the screen, Light and Dark, also on a page with little on it (`position: fixed` + free room as high as the bar; full-height
  pages use `100dvh`). What sticks to the bottom of a phone screen (toast, a save bar) stands above it with `var(--barRoom)`.
- One look of a property (owner rule 26/12/2026, every role, built so far AND later): the short card and the full page of a property are the ones of the public
  website, always from the shared `apps/web/src/components/property/` (`PropertyTile`, `PropertyLook`), never a second design. A panel only adds: the heart in the
  corner of the photo, the state, and what can be done (own cards, address, papers) through their slots. Super Admin's list stays a table. Test `one-look.spec.ts`.
- Black message at the bottom (owner rule 26/12/2026): `useToast` is always ONE line, everywhere, en / hi / gu; keep texts short (`toast.spec.ts` measures them); a
  person's name goes in as `toast({ name, text })`, only the name is cut with "…".
- What opens first (owner rule 26/12/2026): the installed app starts at `/start`: nobody logged in or Customer = website, every other role = own panel. The web
  address = website for all. Every role's menu has "Back to Aangan website" (in `Shell`, so a new panel gets it by itself).
- Input focus (owner rule 15 Dec): every input / textarea / select / dropdown is built with `TextField`, `FieldBox` or
  `data-field`, so on focus (tap, click, Tab) the whole rounded outer border turns --brand, never an inner square;
  the style lives only in design tokens + global.css (test `design/field-focus.spec.ts` enforces it). Autofill keeps the
  field colours (Light / Dark), also from global.css.
- Small fixes (owner rule 15 Dec, V5 point 28): add common small necessary UI fixes yourself (focus highlight, captcha
  "Check again", loading state, clear errors, a way to fix wrong input, 44px tap areas on mobile) with locked colours,
  fonts, layout and components; list them under "Chhote sudhar" in the Testing PDF. New feature / page / flow: ask first.

- Error lines (owner rule 16 Dec): every error message (red box, captcha error, any alert line) is ONE line on phone
  (360px) and web, in en / hi / gu: keep texts short, show them with `OneLine`, add new texts to the E2E one-line check.
  Never tell users that temporary / disposable email is blocked; say only "use another email".

- Forms (owner rule 16 Dec):
  - A half-filled login / registration form clears itself after 2 minutes idle. Not while a code is on its way: it
    waits at least 5 minutes after Send code.
  - A step that is complete goes on by itself (buttons still work), never while the member is still typing.
  - Normal refusals (no account, wrong code, wait) never print a red console line: the website's `api()` asks for soft
    answers (200 + `refused: true`).
  - Never tell whether an email / phone has an account before that email is verified (no enumeration).
  - One email = one account for ever (owner rule 19 Dec): after an email change the old email stays reserved for that
    account (no new account, no other member; the same account may take it back); only Super Admin frees it. A deleted
    or locked account keeps its email / phone until the final delete; after it they may make a new account, never a
    second free demo.
  - OTP had (owner rule 17 Dec, wins over V5-20): per address per hour email 10, SMS 5; only codes never typed in
    correctly count (a code used for a working login does not).
  - Email lock (owner rule 22/12/2026): from "Send OTP" / "Send code" on, the email field is disabled (grey); only the
    "Change email" link at the right of its label opens it again (old code box goes, the text stays to correct it).
    Registration: also locked once the email is verified. Code not sent = the field opens by itself. Settings > Change
    email (new email step) works the same; there the link is called "Edit email".
    No wasted OTP (owner rule 23/12/2026): as long as the field still says the same email (also other capitals / Gmail dots)
    Send stays off and the code already sent stays good; leaving the field unchanged locks it again. Only "Resend" sends
    another code to the same email.
  - Back / Cancel in the middle of a login step (two-step check) asks first ("Stop logging in?", No = stay) with
    `ConfirmDialog`; never lose a half-done login to one wrong tap.

- Validation (owner rule 16 Dec, V5-28, whole app): one schema `packages/validation` used by the frontend AND the
  backend (the backend never trusts the frontend). Every form: Submit disabled until required fields are filled and
  right; a short hint under each wrong field after leaving it (en / hi / gu), no big red box (that is only for server
  answers); spaces trimmed; max lengths; OTP only 6 digits. Email: any real email (not only Gmail), disposable domains
  refused (V5-21), Gmail dot / plus normalised. Phone: +91 then exactly 10 digits, first digit 6-9, only digits can be
  typed (an 11th digit cannot be entered). Build fields with `EmailField` / `PhoneField` / `TextField`; new rules go into
  the shared schema, never only into one screen.

## 4. Tech stack (final, PDF point 12)
- Frontend (website + 7 panels, PWA): Next.js + TypeScript.
- Backend API: NestJS (Node.js + TypeScript). API under `/api/v1` (versioned; PDF point 12 of V4).
- Database: PostgreSQL + Prisma. Files: any storage that speaks S3 (now `versitygw`).
- Login, OTP and all rules in OUR backend (not Supabase Auth). Docker file from day one.
- Since 28/12/2026 all of it runs in Docker on one Hostinger server (test, until 27/01/2027); Vercel, Render and Supabase are no longer used
  (owner). Later his own server: same script, empty database, then with backups. No code change.
- Frontend in 3 layers: design tokens (one file) -> components -> screens. No business rule in the frontend.

## 5. Rules that must never break
- Login: Google + Email OTP. No passwords. 2FA for Super Admin and staff.
- Broker private data (diary, private property, contacts) is visible ONLY to that broker and Super Admin
  (and Super Admin only with the Master Control switch). Support/Staff NEVER.
- Super Admin sees everything in full (owner rule 24/12/2026, now and in every later Part): never a shortened phone, email or any
  other data of a member, in lists, cards, requests (waiting and decided) and search, also of a closed account. Staff keep the
  shortened form where it is one. Not data of a member, so shown to nobody: codes (OTP), keys, secrets. The Master Control switch
  for a broker's private data (line above) stays until the owner says otherwise.
- Aangan takes no responsibility for any money between users. Aangan charges only for its own services:
  subscription, featured listing, promotion, banner, events. Show the "Aangan zimmedar nahi" line where the PDF says.
- Agreement system (PDF V4): nothing is shared between members until both sides accept; proof goes to Super Admin;
  records cannot be edited or deleted. Super Admin > Agreements keeps each one for good, also when the property or an account is gone (owner, 25/12/2026).
- Payments (V5 points 17-18): one Payment Service with adapters UPI (QR), Razorpay, Cashfree; switch from Super Admin.
  UPI mode: member enters UTR -> plan 24-hour provisional -> Super Admin "Payment mila" makes it permanent.
- Map (owner, 25/12/2026, Phase 3.5b): one Map Service with adapters Ola Maps / Google Maps / Free map; Super Admin switches the provider like Payment
  and Captcha (authenticator code + change log), only one whose key is set; down or limit used up = Free map by itself. Keys only in Environment Variables.
- OTP / messages (V5 point 20): one Messaging Service with adapters; Email OTP now over SMTP (V5 point 25).
  Code emails (owner rule 19 Dec): the code on ONE line on every phone (one unbroken number, also in the subject); no
  "double tap" hint (email apps allow no copy button).
  Email provider (owner rule 15 Dec, CHANGES.md): staging = Brevo SMTP on port 2525 (not Gmail); live (Hostinger) = own domain (no-reply@...) with SPF / DKIM / DMARC (steps in Part 12). Super Admin >
  Settings > Login aur OTP > "Email provider" switch, like Captcha / Payment, with 2FA confirm + change log.
  Logins / keys / passwords only in the hosting Environment Variables.
- Captcha (V5 point 25): one Captcha Service with adapters, like Payment and OTP. Cloudflare Turnstile ON now
  (login, registration, inquiry); Google reCAPTCHA adapter built and kept OFF as backup. Super Admin > Master Control >
  Security > "Captcha provider" (Turnstile / Google reCAPTCHA / Off) with 2FA confirm + change log, built only from
  locked components. Keys only in Environment Variables. A new provider later = only a new adapter.
  Box and buttons (owner rule 17 Dec): the captcha box is size "flexible", as wide as the card on every screen (never
  half-width compact); every button that needs the captcha (Send OTP, Continue with Google, Send code) stays disabled
  until it says Success, and off again when the token expires; load failure = clear message + "Check again".
- Startup check (owner rule 15 Dec): the server checks every required Environment Variable on start (missing, and
  wrong where the provider can tell); missing / wrong = the deploy fails and the log names the setting, never its value.
- Login session (owner rule 15 Dec, V5 point 26): "Remember me" ticked = stays logged in, sliding (every use gives the
  full period again), N days without use = logged out (N default 7). Not ticked = logged out when the browser / app
  closes (max 1 day). Super Admin and staff: 30 minutes without use = lock screen
  (owner, 25/12/2026, Phase 2.9; wins over V5-24): only the authenticator code opens it; full login after 12 hours, 5 wrong codes or a closed browser. Remember me has no effect.
  "Switch panel" (Phase 2.9, `/app/switch-panel`): Super Admin tests a role only through marked test accounts (`users.is_test`), never by changing a role, never a real
  member's account. Test accounts and test properties (owner, 25/12/2026, standing permission, never ask again): a panel that gets built brings as
  many test accounts as trying it needs (a migration; the number shown is one nobody can have) and every new kind of property or state goes into
  `listings/test-properties.ts` ("Add test properties"). Test and real data never meet (row-level security); a new table or list of a later Part keeps to it, and a panel that is built becomes "Ready" there.
  N is never hard-coded: Super Admin > Master Control > Security > "Login session" (7 / 15 / 30 or any number), with
  2FA confirm + change log; the new value applies from the next login / refresh. Device lock (V5-23) stays as it is.
- Login method (owner rule 15 Dec, V5 point 27): Super Admin > Settings > Login aur OTP > "Login method" Email / Phone /
  Dono, default Email, 2FA confirm + change log. Phone = only +91 + SMS OTP (Google and email off), selectable only when
  an SMS provider is set and its Test OTP passes. Super Admin / staff login is never blocked by it.
- Demo abuse (V5 point 21): phone number, device fingerprint, Gmail normalisation, business identity, flag to Super Admin.
- Auto-update (V5 point 19): PWA updates silently, never ask users to reinstall or clear cache; min-version check;
  zero-downtime deploy with one-click rollback.
- Demo expired (V5 point 22): login allowed -> straight to plan + payment screen; data kept, listings hidden until paid.
- Device lock (V5 point 23): business roles 1 phone + 1 computer; new phone login auto-logs-out the old one with
  "Aap nahi the?" lock link; customer 2 devices; Super Admin turns 2FA ON/OFF per role (Master Control > Security);
  OFF = member may enable it himself; Super Admin and staff always ON (cannot be switched off).
- Security (V5 point 24, apply in EVERY phase, not at the end): the full table in the PDF. Minimum:
  OWASP top 10 protection, server-side authorization on every request (no IDOR) + DB row-level security,
  encryption of sensitive fields, Turnstile captcha, anti-scraping limits, GPS strip from photos, signed expiring
  file links, virus scan, payment signature + idempotency, encrypted off-site backups with monthly restore test,
  separate dev / staging / live, Sentry alerts, Dependabot + secret scanning + CodeQL, branch protection,
  OWASP ZAP on staging, secrets only in environment settings (never in code or git), audit log for admin/staff.
  Guide the owner step by step to turn on 2FA on all his accounts and SPF/DKIM/DMARC for the domain.
- Speed: first load 1-2 s on 4G, then each screen < 0.5 s. Pagination, indexes, lazy maps.
- Dead code: run `knip` before every phase ends; remove unused code and packages.

## 6. Build order (do not skip)
1. Base: repo, login (Google + Email OTP), roles, design tokens, components
2. Super Admin (basic)  3. Customer panel  4. Public website  5. Broker  6. Builder  7. Developer
8. Vendor  9. Support / Staff  10. Super Admin (rest) + notifications  11. Payments  12. Launch prep
Each panel is built in small phases (a few screens at a time), never all at once.
Dashboard (owner rule 22 Dec): the dashboard of a panel is the LAST phase of that panel's Part, when its data exists; the
"Your dashboard is ready" card goes away then. Without the dashboard the Part is not complete. Only real data; no card for
a feature that is not built yet; when a later Part builds a feature, add its card then. Super Admin: first dashboard at the
end of Part 2, the rest (leads, income, plans, complaints, tickets) in Part 10. A dashboard that is in the locked design is
built exactly as it is; where there is none Claude Code designs it itself (section 23, owner rule 24/12/2026;
no photo is asked for or waited for). Super Admin's is built from the owner's photos (Phase 2.7); a Part that builds a feature adds
its card there from the list in DECISIONS.md "Dashboard: later cards".

## 7. How every session works
1. Read CLAUDE.md, PROGRESS.md, DECISIONS.md, CHANGES.md.
2. Tell the owner in 2-3 lines: what is done, what you will do now. Ask model/effort only if a change is
   really needed (section 2).
3. Work in a small phase. Write tests. Run them. Commit to git after every working step
   (clear message), so we can always go one step back.
4. If an error is not fixed in 2 tries: stop, go back to the last working commit, make the task smaller,
   and tell the owner in one line.
5. Merge (the test server fetches the version by itself) and run the Done ki checklist (section 18).
6. End of phase: self-check against the PDF + DECISIONS.md, update PROGRESS.md (section 8), OWNER-STATUS.md
   (section 17) and the owner guide (section 22), make the Testing PDF
   (section 9), log in CHANGES.md, merge to main (section 12), then send the owner only the link + 3-5 test steps.

## 8. PROGRESS.md (V5 point 15)
- First line: `Overall: NN% done` with date (DD/MM/YYYY). 12 parts with fixed weights (total 100%):
  Base 8, Super Admin basic 8, Customer 14, Public Website 12, Broker 14, Builder 10, Developer 6, Vendor 6,
  Support 6, Super Admin rest + notifications 8, Payments 4, Launch prep 4.
- Each part has a checklist of its PDF features. Part % = done features / total. Overall = sum(part % x weight).
- A feature is "done" only when its tests pass AND the owner tested it and said OK.

## 9. Testing PDF after every phase (V5 point 16)
Create `testing/Testing-Guide-YYYY-MM-DD-<phase>.pdf` in simple Hinglish (Roman):
1. Kya bana (each feature with its PDF section number)
2. Kaise test karein (link, which role/demo account, what to tap, what should appear), step by step
3. Demo accounts  4. Screenshots (390px + desktop)  5. Kya abhi baaki hai  6. Known problems
7. "PDF ke bahar kuch kiya?" -> must be "Nahi", or list suggestions waiting for approval.
Before making the PDF, Claude Code itself checks every feature of the phase against the PDF and DECISIONS.md
(the owner does not review each phase with Claude chat). Anything outside them: remove it, or move it to
"Suggestions (not approved)". If the owner reports a failed point, fix it before the next phase.

## 10. Change requests from the owner
- The owner first discusses every new rule/change in Claude chat, then brings it here.
- Write it in DECISIONS.md with the date before doing it.
- Small change (text, colour, one field): do it in the current phase.
- Big change (new feature, flow change): finish the current phase first, then plan it as its own phase,
  and update PROGRESS.md checklists.

## 11. Everything REAL, nothing fake (owner rule, 15 Dec 2026)
- Build every feature for real from the first day: real Google login (real OAuth app), real Email OTP
  (real email service), real database, real file storage, real push notifications, real payment flow
  (UPI QR mode now). No mock, no fake data in the product, no "demo-only" shortcuts, no "we will connect later".
- When you need an ID or key (Google Client ID / Secret, email service key, VAPID keys, etc.):
  1. Stop and ask the owner for it in simple Hinglish.
  2. Give him exact steps: which website, which buttons, what to copy (with the exact names on that screen).
  3. Tell him WHERE to paste it: the server (`aangan keys` / `aangan extra` in hPanel > Web console),
     never in this chat, never in code or git. Then continue.
- Use free plans of real services during development. Only the hosting moves later (Hostinger KVM 2);
  the product itself must already work end to end.
- Goal: when the last phase is done, the product is directly usable. QA testing and bug fixing happen
  together at the end on this real build, plus the Testing PDF after every phase.
- Exceptions (owner said not now): MSG91 / SMS / WhatsApp OTP provider, WhatsApp bot. Build only what
  DECISIONS.md allows.

## 12. Owner ka kaam karne ka tareeka (owner rule, 15 Dec 2026; wins over older lines above)
1. Self-check: at the end of every phase Claude Code itself matches the work with the PDF and DECISIONS.md and makes
   sure the Testing PDF says "PDF ke bahar kuch kiya? Nahi". The owner will not check every phase in Claude chat.
2. Ask the owner only business questions, in one line, with your recommendation first. Take all technical decisions
   yourself (write the reason in DECISIONS.md).
3. Ask to change the model in the middle of a job only when it is really needed. The model for the NEXT job is always
   named in the last message (section 19).
4. At the end of a phase give the owner only: the test link + 3-5 simple test steps (Testing PDF is still made and
   committed in `testing/`). When he writes "OK", mark the phase done everywhere (PROGRESS.md `[x]`, OWNER-STATUS.md, guide).
   Start the next phase only after he says "haan" to it (section 19).
5. Git: Claude Code does the branch work and the merge to `main` itself (pull request, wait for tests/CI to pass,
   then merge; never a direct push to main). If the owner must press any button (for example in GitHub or
   hPanel), tell him exactly which page and which button.
6. Stop and ask the owner only when an account or key is needed, with full step-by-step instructions
   (section 11: keys only in the hosting Environment Variables page, never in chat).

## 13. CI ke niyam (owner rule, 15 Dec 2026)
1. Every push/PR runs only fast checks: lint (+ knip), typecheck, unit tests, build. Parallel jobs + caches;
   total under 8 minutes (`.github/workflows/ci.yml`). Security scans (gitleaks, Semgrep, audit) run in parallel.
2. On a PR: only the 10-15 most important E2E flows (Playwright tests tagged `@pr`), phone size (390px) + desktop
   (1280px). Full E2E runs nightly and before a release (`nightly.yml`, "Run workflow" button); it never blocks a merge.
3. Never an Android emulator in CI. The PWA's Android test = phone-size browser.
4. Every CI job has `timeout-minutes: 15`. If a job gets slower, making it faster is Claude Code's job.
5. Only docs/md changed (`**/*.md`, `docs/`, `testing/`, `design-reference/`): tests are skipped (paths filter).
6. Flaky test: 1 automatic retry on CI. Still failing: quarantine it (Playwright tag `@quarantine`; unit test file
   renamed `*.quarantine.spec.ts`), write it in DECISIONS.md with date and reason, keep working. Quarantined tests
   still run nightly; fix them soon. Never quarantine a test that fails because the product is broken: fix the bug.
7. After a phase's branch is merged into main, delete that branch. Only one work branch at a time.
   Owner rule 15 Dec: when a chat / session ends (everything merged into main), its claude/... branch is deleted from
   GitHub too. At any time only the branch of the work in progress exists.

## 14. Kharcha, merge, Dependabot aur nayi chat (owner rule, 15 Dec 2026; follow in EVERY chat)
1. No paid plan or paid feature (GitHub Pro etc.) until Part 12 (launch prep), and do not even ask the owner about
   such costs before then. If the free plan lacks something, pick a free alternative yourself and only write it in
   DECISIONS.md.
2. Merge into `main` only when ALL CI checks of that PR are green. Never merge with a red or still-running check; merge only through `tools/merge-when-green.sh` (section 18 point 6).
3. Dependabot: only Node LTS. Weekly, all updates in one grouped PR, major and non-LTS updates ignored
   (`.github/dependabot.yml`). Claude Code handles Dependabot PRs itself (merge only after green CI; the
   `dependabot-merge.yml` workflow does this automatically). Tell the owner only if there is a problem.
4. Ask the owner only business questions, or when a free account or key has to be made (with full steps).
5. New chat: every Phase in a new chat (owner rule 16 Dec); also when the chat is so long that old messages are
   being compacted, or you are getting slow. NEVER in the middle of a phase, always after a phase ends. Before telling the owner: update
   PROGRESS.md, OWNER-STATUS.md, CHANGES.md and DECISIONS.md, commit everything, merge to main after green CI, so the new chat finds
   everything in the files. Then stop and write exactly:
   "Nayi chat ka samay. 1) Bayein taraf '+ New' dabao, repo aangan hi rehne do. 2) Model: <model> + <effort> chuno.
   3) Yeh message bhejo: <exact message>"
   The exact message is always:
   "CLAUDE.md, PROGRESS.md, DECISIONS.md aur CHANGES.md padho. Agla kaam: <phase number aur naam>. Seedha wahin se shuru karo."

## 15. Kisi bhi PostgreSQL par bina badle (owner rule, 15 Dec 2026)
Supabase is no longer used (28/12/2026). The code still runs on any PostgreSQL, plain in Docker (now) or a managed one, with no change.
1. Every migration runs on plain PostgreSQL too. Supabase-only parts (anon / authenticated roles etc.) run only if
   that role exists (`IF EXISTS` check), otherwise they are skipped.
2. CI runs migrations and ALL database tests on BOTH databases on every PR, and both must pass (owner rule 15 Dec,
   after the staging 500): plain PostgreSQL (like the own server) and a Supabase-like database (the app connects as a
   non-superuser owner with CREATEROLE + BYPASSRLS; anon / authenticated / service_role roles present; row-level
   security on). Never only plain PostgreSQL. Before telling the owner a database change works, also run the tests
   locally on a Supabase-like database.
3. File storage only through an S3-compatible adapter (any S3-like storage, no code change).
4. No Supabase-specific feature in app code (no Supabase Auth, no Supabase client / REST API, no Realtime, no Edge
   Functions). Everything goes through our own backend; Supabase is only "a PostgreSQL database + S3 storage".

## 16. Dev PDF base hai, naye badlav CHANGES.md me (owner rule, 15 Dec 2026)
1. `docs/Aangan-Panels-aur-Functionality-v5.pdf` (with points 25-28, 15 Dec 2026) is now the fixed base. It is not
   replaced again.
2. New changes come from the owner in chat. Claude Code writes each one in CHANGES.md with the date (phase
   "Owner rule"), and adds the rule to DECISIONS.md and, if it is a standing rule, to CLAUDE.md.
3. A CHANGES.md owner rule wins over the PDF.

## 17. Owner ka progress page (owner rule, 15 Dec 2026)
- `OWNER-STATUS.md` in the repo root, linked at the very top of README.md (seen as soon as the GitHub repo opens).
  Simple Hinglish (Roman), no technical words: the owner must understand it at a glance.
- Contents, in this order: "Overall: XX% complete" + a progress bar (like `██████░░░░`) + last update date; table of
  the 12 Parts (name, %, status ✅ ho gaya / 🔄 chal raha / ⏳ baaki); "Abhi kya chal raha hai" (1-2 lines);
  "Kya ban chuka hai" (plain list, each item with its test link); "Aage kya banega" (next 3-5 jobs); "Aapko kya karna
  hai" (any job / key needed from the owner, else "Kuch nahi"); "Testing PDF" (link to every phase's PDF).
- The numbers always equal PROGRESS.md. Update it at the end of every phase and commit it together with PROGRESS.md.

## 18. Done ki checklist (owner rule, 16 Dec 2026): before EVERY "ho gaya"
Never tell the owner "ho gaya" / send the test link or Testing PDF until ALL of these pass:
1. The new version is Live on the test server (Hostinger, since 28/12/2026): https://aangans.duckdns.org:8443. After a merge that changes code GitHub
   builds the images ("Images"), the server fetches them by itself (looks every 2 minutes; a version that does not start is left out, the old one
   stays), and "Website" (`website.yml`) waits for the new version and then runs point 2. Red = Claude Code finds out why and fixes it.
   STRICT (owner): the server also carries his friend's product with real customers; nothing of it is ever touched (DECISIONS.md 28/12/2026).
   Claude Code has no login there: what must be done on it, the owner does in hPanel > Web console, one step per message (`tools/server/aangan.sh`).
2. Real browser test on the staging URL (`e2e/staging`, Playwright, phone 360px + desktop): "Website" on GitHub does it after every version. From a cloud
   session the address cannot be opened (only port 443 goes out), so read its result there. It checks
   every button / flow of the phase, all API calls 2xx (only answers that are right, like 401 when logged out, are
   listed as exceptions), not one console error from our code (Cloudflare's own iframe messages are not ours).
   Add every new page and flow of the phase to `e2e/staging/staging.spec.ts`.
3. No 404 anywhere: a page that is not built yet has its link switched off or shows "Jald aa raha hai" (Coming soon).
   Favicon present.
4. Turnstile: E2E uses Cloudflare's official testing keys (the real widget + the real server check, always pass);
   staging uses the real keys.
5. Screenshots phone (360px) and desktop, Light and Dark, in the Testing PDF.
6. Merge (owner rule 17 Dec): ONLY with `tools/merge-when-green.sh <PR number>`. It waits until EVERY GitHub check
   (Semgrep, gitleaks and all others) is complete and green, on 3 polls in a row; any pending / failed / missing check =
   no merge. Never merge by hand or with a raw API call, also not for docs-only PRs (their scans still must be green).
   After the merge (owner rule 28/12/2026): run `tools/main-is-green.sh`, and also at the start of every session. It looks at the checks that run on
   `main` after the merge, the last nightly test and the last look at the website (every 3 hours). Red = find out why and fix it BEFORE the next job starts, and say in
   the last message what was red, why, and what was done. Never leave it for the owner to find.
   A commit with only documents does not put the website up again (paths in `images.yml`).
7. Owner guide and the "Kya bana, kya baaki" list (section 22): the phase's functionality is in `docs/Aangan-Kaise-Chalta-Hai.pdf` (words only, no screenshots) (and new common rules in
   `docs/SaaS-Common-Checklist.pdf`).
8. Only after 1-7 pass: tell the owner "ho gaya" with the link + 3-5 steps and the Testing PDF.

## 19. Poora kaam khud, owner ko ek hi message (owner rule, 16 Dec 2026, changed 22 Dec 2026; wins over older lines above)
- NEVER start a new phase or a new job without the owner's "haan" (owner rule 22 Dec). When a job is done: stop.
- The last message of EVERY job says these 4 things: (1) what the next job is, (2) which model + effort, (3) new chat or
  this one, (4) what is needed from the owner (key, photo, decision, test), or "Kuch nahi".
- The owner does the QA himself: the last message of a phase also says what was built and exactly what to test and how.
- Inside a job he has said yes to, never ask the owner for permission or "OK" in the middle. Do every job end to end yourself: code -> wait for green CI
  -> merge -> the server fetches it -> "Website" check green -> Testing PDF + OWNER-STATUS / PROGRESS update ->
  then ONE message to the owner (link + 3-5 test steps). Then stop and wait for his "haan".
- Ask him only when: (1) he must make a key / account, (2) a new feature or decision that is not in the PDF,
  (3) anything that deletes, costs money or touches live data.

## 20. Live sync, scale aur advance security (owner rule, 17 Dec 2026; applies in EVERY phase, in each phase's Done checklist)
Live sync (web + Android PWA, V5-28 suggestion approved):
- Zaroori events reach every open device at once, without refresh: logout / logout all devices, account lock, device lock
  (V5-23), plan expiry, role / permission change. A few seconds: notification badge, new lead count, listing approve /
  reject, agreement status. All other data: refreshed when the app / tab becomes active again.
- One way only (SSE or WebSocket + Redis pub/sub on Hostinger, with the background queue, V5-10/11). Until it is built the
  pattern is: the screen asks the server every 30 s and when it comes back to focus (`AppGate`). Each panel adds its own
  events in its own Part; this file only holds the rule and the structure.
Scale:
1. No N+1: every list API gets a query-count test; an N+1 fails CI. Needed indexes go in the same migration.
2. One central error handler: the user sees only a plain message (3 languages) + an error ID; never a stack trace, SQL
   or file path (`AllErrorsFilter` is the safety net now).
3. Logs: structured (request ID, user ID, time), never personal data / keys / OTP, kept 30 days; audit log separate.
Advance security:
4. Deny by default: every API needs login + role + "this data is his" check; an API without it fails CI (test
   `security.e2e.spec.ts`: a new open route must be added to its reviewed public list with a reason). Every role x every
   API permission test (authz matrix) grows with each panel.
5. Response whitelist: only needed fields, never another person's phone / email / hash / internal ID; requests accept only
   allowed fields (mass assignment off; the validation pipe already rejects unknown fields).
6. Cookies httpOnly + Secure + SameSite; a new session ID on every login (no session fixation); OTP / token compare is
   timing-safe.
7. Strict CSP + security headers; outside scripts only the needed ones (Cloudflare, Google).
8. The server never fetches a URL a user gave (no SSRF); outside webhooks only with a signature.
9. Abuse: daily limits for listing / lead / contact (V5-24), guess-proof IDs (UUID), alert on bulk scraping.
Big security changes are listed to the owner first; small fixes are done directly and listed in the Testing PDF.

## 21. Scale: users badhne par sirf server jode jaayen (owner rule, 17 Dec 2026; in EVERY phase's Done checklist; plan in `docs/SCALE-PLAN.md`)
1. API stateless: session, rate limit, cache in Redis (or DB), never in process memory; the queue worker (V5-10) is the same
   code as a separate process that can run on another server. Redis address etc. only via Environment Variables.
2. Database: connection pooling (PgBouncer), cursor pagination on every list (no offset), indexes in the same migration,
   heavy read-only queries marked so they can go to a read replica, partition plan for big tables (leads, logs,
   notifications, audit).
3. Search only behind one `SearchService` (now PostgreSQL full-text + PostGIS); a search engine (Meilisearch / OpenSearch)
   later = a new adapter, no panel change.
4. Public pages cached on Cloudflare (ISR, tag-based clean-up); images on S3-compatible storage + CDN, WebP / AVIF.
5. Dashboard feels instant: optimistic update, server confirms, rollback on error; caches are cleared exactly when data changes.
6. Every write API takes an idempotency key (no double work); every outside call has timeout + retry; if an outside service
   is down the rest of the app works (graceful degradation) with a plain message.
7. Speed budget in CI (from Phase 1.12): Lighthouse phone score, page size limit, API p95 test; a fail blocks the merge.
8. Load test: a small one on staging at the end of every Part; Part 12 on Hostinger = 50,000 users; bigger steps as in the
   Scale Plan, each before the move.
Part 1 does now: this rule + SCALE-PLAN.md + timeouts / retry on outside calls + idempotency on write APIs + the CI speed
budget (Phase 1.12). Everything else is added Part by Part.

## 22. Owner guide aur common checklist (owner rule, 19 Dec 2026; in EVERY phase's Done checklist)
1. `docs/Aangan-Kaise-Chalta-Hai.md` + `.pdf` = ONE living guide for the owner (simple Roman Hinglish, no technical
   words), panel by panel: every built feature, how it works, the rules a user meets and "Kaise check karein" steps.
   At the end of EVERY phase: add / change that phase's functionality, rebuild the PDF with
   `python3 tools/md_pdf.py docs/Aangan-Kaise-Chalta-Hai.md docs/Aangan-Kaise-Chalta-Hai.pdf`, update the panel table
   and the date. Link it in OWNER-STATUS.md.
   NO SCREENSHOTS in this guide (owner rule 20 Dec): only how the functionality works, in words. The pictures already in
   it (up to 19 Dec) stay; never add a new one, and do not add new shots to `e2e/guide/owner-guide.spec.ts`. (The
   Testing PDF keeps its screenshots, section 9 and 18.)
2. `docs/SaaS-Common-Checklist.md` + `.pdf` = product-independent rules (security, login, validation, speed, testing,
   CI, owner workflow) for any future product, in English for Claude Code. Whenever a new common (not Aangan-only)
   rule or lesson appears, add it there and rebuild the PDF with `tools/md_pdf.py`.
3. `docs/Aangan-Kya-Bana-Kya-Baaki.md` + `.pdf` (owner yes, 23/12/2026) = one list for the owner, panel by panel: what is
   built, what is left, in which order (simple Roman Hinglish, no technical words). One numbered item per checklist line of
   PROGRESS.md, so the counts are always equal. At the end of EVERY phase: move the finished items, mark the half-built ones
   "Aadha bana", update counts, order and date, rebuild the PDF with `tools/md_pdf.py`.
4. Owner permission (owner rule 20 Dec): in the owner's documents and everything else, do only what he asked. Anything
   extra that he did not ask for (pictures, new sections, new files, new kinds of content) only after his yes. In doubt,
   ask him first in one line.

## 23. UI khud design karo, pehli baar me poora (owner rule, 24/12/2026, LOCKED; wins over older lines above)
Why: plain cards were built first, then he had to make photos / ZIPs and the screen was built a second time. That wasted his
time. He will not send UI photos or ZIPs any more.
1. For every panel and every functionality from now on Claude Code designs the UI itself, for web AND phone (Android), in the
   SAME phase as the function. Never a plain "for now" version, never "send me a photo", never wait for one.
2. Not one layout for all: each screen follows its role and its job (V5-34). First answer: who uses it, what do they do here,
   what must they see first, what do they tap most. Then choose table, lines, cards, form, steps, chart or map.
3. Before building, look at what he already approved, the nearest screen first: `design-reference/` (locked files and photos),
   then the finished screens in `apps/web/src/app/app/`, then the owner entries in DECISIONS.md and CHANGES.md.
4. What he likes (seen in his photos and in what he changed):
   - Clean and premium: white cards on the light grey page, thin lines, round corners, much air, teal only for the main action
     and what is chosen. Status = small pill with a dot (green good, orange waiting, red stopped, grey over).
   - Computer: one card holds everything: small tabs left, search or the one main "+" button right, then a real table with
     clear column names and a footer. Wide space is used; no stack of phone cards or full-width buttons on a computer.
   - Numbers that matter as small cards on top, tappable, only where they help; an orange strip only when something waits.
   - Phone: its own layout, not the squeezed table: one card with lines (mark, name, role pill, city with pin, state) and a
     round arrow; only the necessary information, the rest on tap; chips and search on top; buttons easy to reach.
   - Details and decisions open in a card in the middle: facts as label left / value right, two buttons side by side at the end.
   - Role and city always separate; what can be tapped looks tappable; an empty list = icon + one line + what to do.
   - Components that exist are used again (`ControlTable`, `StatCard`, `ListFooter`, `OptionGroup`, `ConfirmDialog`, ...).
5. Self-check before "ho gaya": screenshots at 360, 390, 1200, 1280 and 1536, Light and Dark, en / hi / gu, long names, empty
   list. Put them next to the nearest approved screen and ask: "Would he send this back?" If yes, make it better first.
6. Really unsure after point 3: ask him ONE simple question with 2 choices and the recommendation first. Not for small things.
7. Locked and approved screens stay as they are (section 3). When he corrects a design, add what was learned to point 4.
