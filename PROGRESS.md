# PROGRESS

Overall: 84.5% done (01/01/2027)

| # | Part | Weight | Done | Progress | Status |
|---|------|--------|------|----------|--------|
| 1 | Base: login, roles, design system | 8% | 78% | `[########--]` | Phases poore; owner ne sab test kiya (OK 19/12/2026); Sentry chalu (19/12/2026). Baaki lines: company details, aage ke Parts |
| 2 | Super Admin (basic) | 8% | 90% | `[#########-]` | 2.1 se 2.9 poore, owner OK 25/12/2026; ticket / complaint aur role ki permission Part 9 ke saath, owner OK 30/12/2026. Baaki 3 lines: lead / income (10, 11), demo ka "limited access" (sawaal), paid ki ginti (11) |
| 3 | Customer panel | 14% | 88% | `[#########-]` | 3.1 se 3.10a sab bane, owner OK 25/12/2026. Baaki 5 lines: virus scanner (Part 12), plan / Featured broker / points ka inaam (Part 11) |
| 4 | Public Website | 12% | 96% | `[##########]` | 4.1 se 4.7 bane, owner OK 26/12/2026; project ka page (6.3) aur township / plotting ki list (7.4) owner OK 27/12/2026; vendor ka page aur list (8.1) owner OK 29/12/2026; events aur Featured (10.13) owner OK 31/12/2026. Baaki 1 line: rajya / jilla / taluka (doosre shehar ke saath) |
| 5 | Broker panel | 14% | 97% | `[##########]` | 5.1 se 5.9 sab bane, owner OK 26/12/2026. Baaki 1 line: plan kharidna aur bill (Part 11) |
| 6 | Builder panel | 10% | 91% | `[#########-]` | 6.1 se 6.9 sab bane, owner OK 27/12/2026. Baaki 2 lines: plan kharidna aur paid prachar (Part 11) |
| 7 | Developer panel | 6% | 94% | `[#########-]` | 7.1 se 7.9 bane, owner OK 27/12/2026. 7.10 aur 7.11 bhi, owner OK 28/12/2026. Baaki 1 line: plan kharidna (Part 11) |
| 8 | Vendor panel | 6% | 89% | `[#########-]` | 8.1 se 8.9 sab bane, owner OK 29/12/2026. Baaki 2 lines: plan kharidna aur Featured (Part 11) |
| 9 | Support / Staff panel | 6% | 100% | `[##########]` | 9.1 se 9.11 sab bane, owner OK 30/12/2026 |
| 10 | Super Admin (rest) + notifications | 8% | 94% | `[#########-]` | 10.1 se 10.14 sab bane, owner OK 31/12/2026. Baaki 2 lines: SMS ki company (Phase 2), income / plan ke card (Part 11) |
| 11 | Payment system | 4% | 0% | `[----------]` | 11.1 se 11.9 bane, owner ka test baaki (01/01/2027). Phir 11.10 se 11.10 |
| 12 | Launch prep: security, speed, live server | 4% | 0% | `[----------]` | |

Rule: a feature counts as done only when tests pass AND the owner tested it and said OK.
Part % = done lines / total lines of that part. Overall % = sum(part % x weight).

## Abhi kya chal raha hai
Phase 1.1-1.5: owner OK. 1.5a (focus) + 1.5b (login screen sudhar, Login method point 27): bane, tests pass, owner OK 17/12/2026.
1.5c (16/12/2026): staging test ke fail theek (Send OTP 400, login-options 404, /register 404, favicon, /app console 401) + Done ki checklist.
1.5d (16/12/2026): login sudhar (OTP auto-verify, galat code par box khaali, Resend timer, account nahi sirf code ke baad, 360px compact captcha), rate limit (per IP + per account, config se, 429 + 3 bhasha, Super Admin alert log), har ghante captcha / email check; Send OTP 400 = Render par galat Turnstile secret (owner ne badla).
1.5e (16/12/2026): validation ka ek schema (packages/validation) website + server, login Send OTP sahi email tak band + field ke neeche hint, disposable email band, PhoneField (+91, 10 ank, 6-9), IP limit dheeli (CGNAT) + CF-Connecting-IP setting, staging load test 5,000 request 0 block, Vercel wait 30 minute.
1.7 (16/12/2026): Registration 2 step (locked) bana, tests pass, owner OK: role + 2 alag sahmati box, naam / phone +91 / email code / shehar, sahmati record (version ke saath), phone unique + encrypted, ek insaan ek demo (phone / email / device, Pending + nishaan), demo din Super Admin setting se (default ON), login me account na ho to email verified ke saath registration. Line 18 ka "policy badle to dobara sahmati" screen 1.9 me.
1.7a (16/12/2026, owner ke test ke baad): console me laal line nahi (normal jawab 200 + refused), login "Create account" ek baar, registration ke dono step apne aap aage, email verify hote hi "account pehle se hai", 2 minute idle par card khaali. Staging 67ab93f, 24 / 24 pass. Owner OK 16/12/2026 (1.7 + 1.7a).
1.7b (17/12/2026, owner rule): captcha box har screen par "flexible", card ki poori chaudai (320-412px aur desktop); Send OTP + Continue with Google (aur registration Send code) Success tak band, token khatam par phir band; load fail par message + Check again. Staging 3bec24b, 28 / 28 pass. Owner OK 17/12/2026.
1.6 (16/12/2026): Google login asli (apna server, PKCE + state + nonce), Remember me Google ke baad bhi, account Google id / email se; captcha tick bhasha / theme badalne par bana rehta hai. Staging Live (e1d9bf9), google: ok, owner OK 16/12/2026.
1.8 (17/12/2026): har role ka dashboard shell (locked: side menu, header, neeche 5 tab, Add sheet, drawer, profile menu), demo banner + trial card, Pending / Demo khatam (plan screen) / Block screen, Call + WhatsApp (support number env se), Coming soon pages, 3 bhasha, Light / Dark. Tests pass (unit 99, API, E2E phone + desktop), PR #42 merge, Render + Vercel Live (b985988), staging browser test 34 / 34 pass, owner OK 17/12/2026 (support number Render me set).
1.9 (17/12/2026): Settings (profile edit, theme Light / Dark / Auto, text size, bhasha, devices list + sab device se logout, data request, account delete phone + email + code), Terms / Privacy ke public page (/terms, /privacy), policy badle to dobara sahmati ki screen. Tests pass (unit 106, API 8 naye, E2E phone + desktop). Staging 6991b16 Live (API + web), browser test 42 / 42 pass; owner OK 17/12/2026.
Testing PDF: `testing/Testing-Guide-2026-12-17-phase-1.10b-otp-limit-back-popup.pdf`, `testing/Testing-Guide-2026-12-17-phase-1.10-device-lock-2fa.pdf`, `testing/Testing-Guide-2026-12-17-phase-1.9-settings-terms.pdf`, `testing/Testing-Guide-2026-12-17-phase-1.8-dashboard-states.pdf`, `testing/Testing-Guide-2026-12-17-phase-1.7b-login-captcha-buttons.pdf`, `testing/Testing-Guide-2026-12-16-phase-1.7a-login-register-fixes.pdf`, `testing/Testing-Guide-2026-12-16-phase-1.7-registration.pdf`, `testing/Testing-Guide-2026-12-16-phase-1.6-google-login.pdf`, `testing/Testing-Guide-2026-12-15-phase-1.5b-login-fixes.pdf`, `testing/Testing-Guide-2026-12-16-phase-1.5c-fixes.pdf`, `testing/Testing-Guide-2026-12-16-phase-1.5d-login-monitoring.pdf`. Test link: https://aangan-snowy.vercel.app/login
1.10 (17/12/2026): Device lock (business 1 phone + 1 computer, customer 2, admin / staff 1 + 1; naye device par purana auto logout + email "Aap nahi the?" -> account lock + Super Admin ko nishaan), authenticator 2FA (Super Admin / staff hamesha; member Settings se; role-wise switch ka niyam; 5 galat code = 15 min ruko; ek code ek baar), pehla Super Admin account (SUPER_ADMIN_EMAIL se). Tests pass (unit web 112, API 155, E2E phone + desktop); staging 46 / 46; owner OK 17/12/2026 (khud haath se test kiya).
1.10b (17/12/2026, owner test ke baad): "Code expired" me Resend button ka naam; email ke lock link ka address theek (localhost nahi); OTP had: email 10 / SMS 5 ghante me, sahi daala code ginti me nahi (owner rule); 2-step check par Back / Cancel dabane par "Login beech me chhodna hai?" popup (Nahi = wahi raho). GitHub: repo public, CodeQL + secret scanning + branch protection.
1.11 (17/12/2026): PWA: manifest + icons (phone par install), service worker (sirf hash wali files + offline page, pages / API kabhi save nahi), chupchaap auto-update (type karte waqt 'Naya update tayyar', screen chhodte hi lag jaata), minimum version check (/api/v1/app/version-policy), 404 / error (Error ID) / offline page 3 bhasha. Tests pass (unit web 119, API 157, E2E @pr 70); staging 1ff5a15 Live (API + web), browser test 48 / 48 pass. Owner ne 4 test khud kiye, OK (17/12/2026). 1.11b (owner kehne par): Settings me "Install app" button, authenticator screen se "Back to website" hata, 10 minute baad apne aap login screen. Testing PDF: `testing/Testing-Guide-2026-12-17-phase-1.11-pwa.pdf`.
1.11c (18/12/2026, owner kehne par): alag rang ke email (login neela, registration hara, delete laal + chetavani, naya device narangi) + code bada dabbe me (double tap), phone Home par locked Good morning card, website par install ki patti, install ho chuki app me button nahi. Tests pass (API 159, web 120, E2E 74). Owner OK (23/12/2026).
1.11d (18/12/2026): install patti: "Later" dabane par pakka 4 minute baad wapas (7 din nahi). Header me icon nahi (owner). Footer ka "Install Aangan app" link locked website ke saath Part 4 me.
1.11e (18/12/2026, V5-24 + owner faisla): Settings me Email badalna: purane email par code, phir naye email par code; purane email par "Your email was changed. Not you? Lock" (lock link); audit log (purana email encrypted); Google link hata; 3 bhasha, beech me band karne par poochhta hai. Tests pass (API 165 dono database, web 122, E2E @pr phone + desktop); PR #63 merge, staging 129d4cb Live (API + web), browser test 50 / 50 pass. Owner OK (23/12/2026). Testing PDF: `testing/Testing-Guide-2026-12-18-phase-1.11e-email-change.pdf`.
1.12 (18/12/2026): suraksha pass + Live sync base: sakht CSP (har page par naya nonce), request ID (log / audit / error me), JSON logs (personal data saaf), audit log base (ek writer, personal keys mana, Super Admin / staff ka har badlav), Sentry API + website (sirf DSN ke saath; owner ki key baaki), live line /api/v1/live (sab device se logout, device lock, lock, delete = doosre khule device par turant), idempotency key (member ke write routes, CI test), bahar ki service par safe retry, CI speed budget (API p95 + phone Slow 4G page test). Tests pass (API 192 dono database, web 128, E2E @pr phone + desktop); PR #65 + #66 merge, staging API a993f0f + web 23f0033 Live, browser test 56 / 56 pass. Owner OK (23/12/2026). Testing PDF: `testing/Testing-Guide-2026-12-18-phase-1.12-security-live-sync.pdf`.
Owner ne 17/12/2026 tak ka saara kaam (1.1-1.10b) khud haath se test karke OK kiya.
19/12/2026: owner ne aaj tak ka saara kaam (1.11c, 1.11d, 1.11e, 1.12) bhi khud QA test karke OK kiya. Sentry owner ne hold par rakha, phir usi din khud chalu kiya (Sentry free account, EU data, 2 projects: node-nestjs API + aangan-web website, alert "High priority issues" = har nayi galti par email).
19/12/2026 (owner rules): email ka code phone par ek line me + "double tap" line hati; purana email (email badalne ke baad) hamesha usi account ke naam reserved (naya account nahi, doosra member nahi; Super Admin free karega, Part 2); owner ke staging test accounts (delete / lock) saaf; nayi owner guide `docs/Aangan-Kaise-Chalta-Hai.pdf` (har phase update) + common checklist `docs/SaaS-Common-Checklist.pdf`. Testing PDF: `testing/Testing-Guide-2026-12-19-owner-rules.pdf`.
20/12/2026: owner ne 19/12/2026 ke owner rules (email code ek line, purana email reserved, test accounts saaf, guide + checklist) aur Sentry bhi khud QA test karke OK kiya. Aaj tak ka sab kaam owner OK. Company details aur purani branches delete: owner ne baad ke liye pending rakha.
2.1 (22/12/2026): Super Admin > Members (list, search naam / email / poora phone, role + status filter, 20-20 ke page), member ka page (contact, demo, login, history), Suspend / Block / Open again (wajah + authenticator code), Approvals (laal nishaan + kaaran; demo ke saath ya bina demo manjoor, namanjoor). Member ki khuli screen turant badalti hai. Tests pass (API 207, web 133, E2E phone + desktop); PR #76 + #77 merge, staging API 4c59a34 + web 70bd0c2 Live, browser test 62 / 62 pass (login ke andar wale kaam robot staging par nahi kar sakta, woh E2E me test hue). Offline page internet aate hi ab khud wapas khulta hai (staging test me mila, theek kiya). Owner OK (23/12/2026). Testing PDF: `testing/Testing-Guide-2026-12-22-phase-2.1-members-approvals.pdf`.
2.1 naya design (22/12/2026, owner ke 4 photo, V5-33): Staging b802cdc Live, 62 / 62 pass. Testing PDF `testing/Testing-Guide-2026-12-22-phase-2.1-members-design.pdf`. Members me 4 card, naarangi patti, computer par table (Review / View, 3-dot menu), phone par har member ka card, beech me review card, phone par "Full details" line; page number + ek page par 10 / 20 / 50 / 100 (V5-35) Members aur Approvals me, ginti yaad rehti hai; aage ke har screen ke UI ka niyam (V5-34). Tests pass, owner OK 23/12/2026.
2.1 Approvals ka naya design (22/12/2026, owner ke 4 photo): `design-reference/superadmin-approvals/`, web + phone, "Approve selected"; Members ke 4 card tap hote hain, phone par sab member ek hi card me, computer par 3-dot ki jagah gol teer; naam ke neeche email hamesha ek line. Staging 478faf9 Live, 62 / 62 pass. Testing PDF `testing/Testing-Guide-2026-12-22-phase-2.1-approvals-design.pdf` (2.1 ka poora test isi se). Tests pass, owner OK 23/12/2026.
6 badlav (23/12/2026, owner): Login ka title beech me; Super Admin / staff ko Delete account nahi; email sach me badle tabhi naya OTP; Terms / Privacy se "Back to dashboard"; menu Home > Approvals > Members; Manage account alag page (/app/account). Live 2e458f4, staging 64 / 64 pass, owner OK (23/12/2026).
Back button (23/12/2026, owner): aakhri screen par Back dabane se "Log out?" poochhta hai, login card nahi aata. Live 932e0b9. Owner ko bug mila (tez Back se Google ka page): theek kiya, Live b3ea5e8, staging 66 / 66 pass, owner OK (23/12/2026).
Email lock (22/12/2026, owner rule): Login, Registration aur Settings > Change email ("Edit email") me code bhejne ke baad email band, "Change email" se khule. Tests pass (web 150, E2E 120). Staging 36a3b3d Live, 62 / 62 pass; owner OK (23/12/2026).
Tareekh ka naya format (22/12/2026, owner rule): har jagah 17/12/2026, teeno bhasha; code me ek hi jagah se (`lib/date.ts`), test ke saath. Staging aa7094a Live, 62 / 62 pass; owner OK (23/12/2026).
23/12/2026: owner ne Phase 2.1 aur aaj tak ka saara kaam khud QA test karke OK kiya aur LOCK kar diya: bani hui screens sirf owner ke kehne par badlengi.
2.2 (23/12/2026): member tools: kai members ek saath Reject / Suspend / Block, ek ya sab device se logout, two-step login reset, purana email Give back / Free, duplicate account band; 10 backup codes, New backup codes, Change phone. Tests pass (API 234 dono database, web 167, E2E 134 phone + desktop, asli Back button 7); PR #97, staging b7548b6 Live, 66 / 66 pass. Testing PDF `testing/Testing-Guide-2026-12-23-phase-2.2-member-tools.pdf`. Owner OK (23/12/2026).
2.2, owner ke 4 badlav (23/12/2026): backup codes ki PDF / TXT file, login card ki jhalak theek, Suspend dino ke liye (apne aap khulta hai) aur Block alag, Choose action me Open again + ginti. Tests pass (API 236 dono database, web 174, E2E 138 phone + desktop, asli Back button 7); PR #99, staging 1923f3b Live, 66 / 66 pass. Testing PDF `testing/Testing-Guide-2026-12-23-phase-2.2-4-badlav.pdf`. Owner ne poora Phase 2.2 (4 badlav ke saath) test karke OK kiya, lock (23/12/2026).
2.2a (23/12/2026): Super Admin > Settings > Edit Terms & Privacy: har section 3 bhasha me, draft, preview (Changed ka nishaan), publish authenticator code se, purane version hamesha ke liye, sab members se dobara sahmati. Tests pass (API 247 dono database, web 186, E2E 142 phone + desktop); PR #104, staging 1bc25e7 Live, 74 / 74 pass. Testing PDF `testing/Testing-Guide-2026-12-23-phase-2.2a-terms-privacy.pdf`. Owner OK 23/12/2026.
2.2b (23/12/2026): Terms / Privacy har section par pehle option: sirf English (Hindi / Gujarati apne aap) ya teeno bhasha khud likho; publish par "sab dobara agree karein" ya "chhota sudhar". PR #106, staging 4ce8479, staging test 74 / 74; teeno bhasha khud: PR #109, staging ae3232f Live, 74 / 74 pass. Owner ne test karke OK kiya, lock (23/12/2026). Asli Google translation ki jaanch tab jab owner GEMINI_API_KEY Render me dale (zaroori nahi).
Naya dev PDF (points 25-35) docs/ me aa gaya.

2.4 (24/12/2026): Super Admin > Settings > Security (role-wise two-step login ON / OFF, role-wise device ginti 1-5), Super Admins (jodna, access band / kholna), Who changed what (har badlav, search, 5 hisse). Tests pass (API 277 dono database, web 199, E2E phone + desktop). Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.4-security.pdf`; owner OK 24/12/2026.

2.5 (24/12/2026): Super Admin > Settings > Staff (log jodna, role dena, two-step login reset, access band / kholna; PDF ke 7 role + apna role, 22 permission, data scope), Phone number changes (member Manage account se maange, Super Admin ya permission wala staff haan / na kare, 90 din me ek baar, purana number "use ho chuka"). Tests pass (API dono database, web, E2E phone + desktop). Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.5-staff.pdf`; owner OK 24/12/2026.

2.6 (24/12/2026): Super Admin > Settings > Categories and cities (property type, vendor category, shehar aur uske vistar: jodna, naam badalna, hataana / wapas laana, 3 bhasha), RERA numbers (builder / developer Manage account se number bheje, Super Admin ya permission wala staff badge de / na kare / hataaye; ek RERA = ek demo ka laal nishaan). Tests pass (API 292 dono database, web, E2E phone + desktop). Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.6-lists-rera.pdf`; owner OK 24/12/2026.

2.7 ka search (24/12/2026): Super Admin Home par search box > Search page: member (naam, email, poora phone, RERA number), Super Admin / staff, invite code, category / shehar / vistar; har kism ki ginti ke tab. Ek hi `SearchService` ke peeche. Tests pass (API dono database, web, E2E phone + desktop). Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.7-search.pdf`; owner OK 24/12/2026.

Invite link = sirf uska role (owner rule 24/12/2026): bana, owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-invite-role.pdf`.

Settings ki jagah (owner, 24/12/2026): Super Admin ke Settings me "Aangan control" sabse pehle, theme uski purani jagah; computer ke side menu me Members ke neeche Settings. Sirf jagah badli. Bana, owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-settings-order.pdf`.

RERA "Give again" (owner haan, 24/12/2026): hataya hua badge ek tap me wapas. Bana, owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-rera-give-again.pdf`.

Aangan control ka naya design (24/12/2026, owner ke 12 photo): Demo, Phone number changes, RERA numbers, Categories and cities, Staff, Super Admins computer par ek card + table; sirf look. Phone ka design alag kaam me bana (neeche). Bana, PR #126, staging 6ae7e56 Live, 110 / 110 pass; owner OK 24/12/2026, lock. Testing PDF `testing/Testing-Guide-2026-12-24-aangan-control-design.pdf`.

Aangan control phone par (24/12/2026, owner ke 16 phone photo): wahi 6 screen phone aur tablet par ek card me line, line dabane par beech me card (jaankari + button). Computer aur API waise hi. Bana, PR #130, staging 595f1e3 Live, 108 / 110 pass (bacha 1 test, phone + computer: Google login ki key ki jaanch, is kaam se alag, login khud chal raha tha; jaanch ab fail par 5 minute me dobara hoti hai); owner OK 24/12/2026, lock. Testing PDF `testing/Testing-Guide-2026-12-24-aangan-control-phone.pdf`.

Owner ke 3 sudhar (24/12/2026): phone ki neeche wali bar hamesha screen ke ant me (Light / Dark); card khula ho to peeche ki screen scroll nahi hoti (poora platform, aage ke liye bhi niyam); Super Admin ko phone aur email poore. Bana, PR #132, staging eb19efd Live, 110 / 110 pass; owner OK 24/12/2026, lock. Testing PDF `testing/Testing-Guide-2026-12-24-card-scroll-full-data.pdf`.

2.7 Dashboard (24/12/2026, owner ka ZIP): Super Admin ka Home ab asli dashboard (Aaj kya karna hai, number card, naye members 7 / 30 din, role / shehar / demo, sabse naye members, kisne kya badla), "To do today" ka poora page, aur phone ki neeche wali nayi tairti bar har role aur har screen par. Tests pass (API 308 dono database, web 217, E2E phone + desktop). PR #135, staging df0c39a Live, 114 / 114 pass; owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.7-dashboard.pdf`.

Dashboard par owner ke 4 sudhar (24/12/2026): purana greeting card phone ke Home par wapas; neeche ki bar badi, sirf icon, chhota gol nishaan (har role); upar jaane wala arrow bar ke paas apni jagah par. PR #137, website c4fefb5 Live, 114 / 114 pass; owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.7-bottom-bar.pdf`.

Dashboard, owner ke 2 aur badlav (24/12/2026): neeche ki bar hamesha poori chaudai me, upar jaane wala arrow uske upar apni jagah me; greeting card me subah / dopahar / shaam / raat ka animation (pasand na aaye to nikalna hai). PR #139, website ebbd36a Live, 114 / 114 pass; owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.7-greeting-scene.pdf`.

Dashboard, owner ka ZIP "To do today, phone" + greeting card ka animation (24/12/2026): phone par har tarah ke kaam ki ek line, ginti, "late" wali narangi goli; greeting card me chidiya, patang, toot-te taare. Greeting card owner ko pasand hai, rahega. PR #141, 8ce8364 Live, 114 / 114 pass; owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-24-phase-2.7-todo-phone.pdf`.

Owner ke 2 badlav (24/12/2026): (1) kaam ke beech Back dabane par sawaal "Cancel this work?", har role, aage bhi (test khud pakadta hai); (2) Aangan control me "Reset to default" (two-step login, device, demo ke niyam, 7 staff role). PR #143 aur #144, 140f0f8 Live (Render + Vercel), 114 / 114 pass; owner OK (24/12/2026), lock. Testing PDF `testing/Testing-Guide-2026-12-24-back-asks-reset.pdf`.

Owner ke "haan" par 2 sujhaav (24/12/2026): (1) sirf dekhne wale card, side menu aur Plus par Back sirf usi ko band karta hai; (2) aadhe bhare registration aur login ke code par Back pehle poochta hai. Har role, aage bhi. PR #146 aur #147, website 606da2f Live (API wahi, 140f0f8), 114 / 114 pass; owner OK (25/12/2026), lock. Testing PDF `testing/Testing-Guide-2026-12-24-back-cards-login.pdf`.

Test link (staging, 28/12/2026 se Hostinger): website https://aangans.duckdns.org:8443 (API usi pate par: `/api/v1/health/ready`, docs `/api/v1/docs`). Vercel, Render, Supabase ab use nahi hote.
Sudhar (23/12/2026, owner haan): Super Admin / staff ka 30 minute idle logout pakka: khuli screen ki apni jaanch aur list refresh ab "use" nahi gini jaati; padhna / likhna gina jaata hai. Koi screen nahi badli. PR #111, Staging cac8a9c Live, 74 / 74 pass; owner OK 24/12/2026. Testing PDF `testing/Testing-Guide-2026-12-23-idle-logout-fix.pdf`

12.1a (28/12/2026): poora Aangan (website, API, database, files) owner ke Hostinger server par, Docker me, apne darwaze 8443 par; naya version khud aata hai (jaancha: 2adbdd7), GitHub ki "Website" jaanch har version par 351 test aur har 3 ghante ek nazar. Owner OK 28/12/2026. Testing PDF `testing/Testing-Guide-2026-12-28-phase-12.1a-hostinger.pdf`.

## Agla kya hai
Part 1 ke saare phase ban gaye aur owner ne test karke OK kiya (19/12/2026). Part 2 Super Admin (basic) chal raha hai. Phase 2.1 poora, owner OK 23/12/2026. Phase 2.2 bhi poora, owner OK 23/12/2026. Phase 2.2a (Terms / Privacy edit) poora, owner OK 23/12/2026. Phase 2.2b (translation apne aap ya khud) poora, owner OK 23/12/2026. Phase 2.3 (demo control) aur 2.4 (suraksha, change log, doosra Super Admin), 2.5 (staff, role, phone badalne ki approval), 2.6 (category / shehar, RERA badge), 2.7 ka search poore, owner OK 24/12/2026. "Aangan control" ka naya design computer par bana, owner OK 24/12/2026; phone par bhi bana, owner OK 24/12/2026. 2.7 ka dashboard bhi poora, owner OK 24/12/2026. Agla (owner haan 25/12/2026, ek raat): 2.8, phir 3.1 se 3.4, samay bacha to 3.5 (DECISIONS.md "Raat ki chhoot 25/12/2026").

Dashboard ka niyam (owner 22/12/2026): har panel ka dashboard us Part ka AAKHRI phase hai, sirf asli data; jo feature bana nahi uska card nahi; aage ka Part feature banaye to uska card tab jode. Dashboard ke bina Part poora nahi.
Har list me page number + records per page (V5-35, CLAUDE.md section 3); har naya screen V5-34 ke niyam se.

Part 2 ke phase (line number neeche ki Part 2 list ke):
- [x] 2.1 (owner OK 23/12/2026) Members list + member page + suspend / block / open again + approval queue + naya design + records per page: line 4, 5, 7, 15 (queue), 16, 25 (bana)
- [x] 2.2 (owner OK 23/12/2026) Member tools: bulk actions, force logout / session reset, duplicate merge, reserved email free, lock ke baad purana email wapas, 2FA backup codes + 2FA reset: line 8 (member hissa), 9, 23, 24
- 2.2a (poora, owner OK 23/12/2026) Terms / Privacy edit (owner haan 23/12/2026): 3 bhasha, publish se pehle preview, purane version ka record, dobara sahmati: line 26
- 2.2b (poora, owner OK 23/12/2026) Terms / Privacy sirf English (Hindi / Gujarati apne aap) ya teeno khud, chhota sudhar bina dobara pooche: line 27
- 2.3 (bana, owner OK 24/12/2026; PR #114, staging b59c520, 80 / 80 pass) Demo control: line 10-14, 15 (ON / OFF switch)
- 2.4 (bana, owner OK 24/12/2026; PR #115, staging 654e771, 88 / 88 pass) Security settings, audit log page, doosra Super Admin: line 21, 22
- 2.5 (bana, owner OK 24/12/2026; PR #116, staging f20057c, 96 / 96 pass) Staff roles / permissions + phone badalne ki approval: line 19, 20
- 2.6 (bana, owner OK 24/12/2026; PR #117, staging 978feb4, 104 / 104 pass) Master data + RERA badge: line 18, 6
- 2.7 (aakhri) Global search (bana, owner OK 24/12/2026; PR #118, staging d095f21, 108 / 108 pass), phir Dashboard + "Aaj kya karna hai": line 3, 1, 2. Dashboard owner ke ZIP se bana (24/12/2026; PR #135, staging df0c39a Live, 114 / 114 pass), owner OK 24/12/2026; leads, income, plans, complaints, tickets ke card Part 10 me.
- 2.8 (bana, owner OK 25/12/2026; PR #150, staging 1996132 Live, 116 / 116 pass) Dashboard ki adhoori cheezein, owner ki photo se: My notes, calendar + hafte ki patti, From - To date range
- 2.9 (bana, owner OK 25/12/2026; PR #169, staging e143960 Live, 132 / 132 pass) Lock screen (30 minute, authenticator code) + Switch panel (6 test account): line 28, 29
- Listing wali line (17, bulk listing, listing ka owner) listing ke saath (Part 3); Customer ke Buyer / Seller / Rent / Farmer / Industry (line 4) 3.1 me bane, owner OK 25/12/2026.

---

## PDF section numbers (legend)
Sab references `docs/Aangan-Panels-aur-Functionality-v5.pdf` ke hain.
- **Web** = Public Website (page 2)
- **Common** = Sabhi Panels me Common Functionality (page 3-4)
- **P1** Super Admin (p5-6), **P2** Builder (p7), **P3** Developer (p7-8), **P4** Broker (p9),
  **P5** Customer (p10-11), **P6** Vendor (p11), **P7** Support / Staff (p12-13)
- **V3-n** = Version 3 niyam n (p14-16), **V4-n** = Version 4 point n (p17-19), **V5-n** = Version 5 point n (15-24)
- **Client-n** = `docs/Aangan-Client-Samajh-Hindi.pdf` section n (sirf wording / clarity ke liye)

Security (V5-24) har part me lagegi; jo cheez sirf server / launch par hoti hai woh Part 12 me hai.

---

## Part 1: Base (login, roles, design system) - 28 / 36

**Dhaancha**
- [x] 1. Repo setup: frontend (Next.js PWA) + backend (NestJS) + database (PostgreSQL + Prisma), Docker file pehle din se (V3-12) (1.1 + 1.2: owner OK)
- [x] 2. Saari API `/api/v1/...` par + apne aap banne wala API documentation (OpenAPI/Swagger) (V4-12) (1.1: owner OK)
- [ ] 3. Backend aur frontend alag; frontend me koi business rule nahi; har panel/feature alag module, stateless API (V4-13, V4-10) (1.1 OK; har naye panel/module ke saath chalta rahega)
- [ ] 4. Free test link: Vercel (website) + Render (API) + Supabase (database + storage); dev / staging / live alag (V4-10, V5-24 "Teen duniya") (1.2: dev + staging bane, owner OK; live = Hostinger, Part 12)
- [ ] 5. Bina downtime deploy: health check, ek click rollback, pehle staging phir live (V5-19) (1.2: health check + sirf hare checks par deploy + migration apne aap, owner OK; rollback = Render Deploys > Rollback; live Part 12)
- [x] 6. Code ki safety: GitHub Dependabot, secret scanning, CodeQL, main branch protection, tests pass ke bina merge nahi (V5-24 "Code") (17/12/2026: repo public; CodeQL CI me, secret scanning + push protection + Dependabot alerts ON, main protection: PR zaroori, 5 checks zaroori (CI passed, gitleaks, Semgrep, CodeQL, packages), bypass band; owner ne khud lagaya, OK)
- [x] 7. Dead code check: ESLint no-unused + knip, CI me fail ho to merge nahi (V4-10) (1.1: owner OK)

**Design system**
- [x] 8. Design tokens ek file me (rang, font Plus Jakarta Sans + Noto Devanagari/Gujarati, size, spacing, radius, shadow) locked design se (V4-13, CLAUDE 3) (1.3: owner OK)
- [x] 9. Component library: button, card, form field, table, chip, toast, skeleton, empty screen, pagination, back-to-top (V4-13, Common p4) (1.3: owner OK; input focus style owner rule 15/12/2026: 1.5a)
- [x] 10. 3 bhasha: English (default), Hindi, Gujarati; saara text language files me; switch karte hi poora product (Common p4) (1.3: owner OK)
- [x] 11. Light / Dark theme, default Light, header toggle + Auto option (Common p4) (1.3: owner OK)
- [x] 12. Font bada-chhota karne ka option, bade button, saaf contrast (Common p4) (1.3: owner OK)

**Login aur registration**
- [x] 13. Messaging / OTP Service (adapter wala): Email OTP abhi (staging: Brevo SMTP port 2525; live: apna domain; owner rule 15/12/2026); SMS / WhatsApp adapter ka sirf dhaancha, koi provider connect nahi (V5-20) (1.4: bana, tests pass, owner OK 15/12/2026)
- [x] 14. OTP niyam: 6 ank, 5 min expiry, 30 sec baad dobara, ghante me 5 tak, 5 galat par 15 min rok, OTP hashed save (V5-20, V4-10, V5-24) (1.4: bana, tests pass, owner OK 15/12/2026. Owner rule 17/12/2026: ghante me email 10 / SMS 5, sirf bina use kiye code gine jaate hain)
- [x] 15. Login screen (locked): Google + Email OTP, "Remember me" (lamba session), "By continuing you agree..." line, koi password nahi (V3-2, V4-10) (1.5 email OTP: owner OK; 1.6 Google login: owner OK 16/12/2026)
- [x] 15a. Login session (owner rule 15/12/2026, V5 point 26): Remember me = 7 din sliding, tick nahi = browser band par logout (max 1 din), Admin / Staff 30 min idle; din Super Admin setting se (1.5: owner OK. Email OTP login + session + logout. Google 1.6 me, poora login 1.7 registration ke baad apne account se)
- [x] 15b. Login method (owner rule 15/12/2026, V5 point 27): Email / Phone / Dono, default Email, Super Admin setting (2FA + change log), Phone sirf SMS provider ke saath (1.5b: backend + login screen bane, tests pass; owner OK 17/12/2026. Super Admin screen 1.10 ke baad; phone field SMS provider ke saath)
- [x] 16. Registration 2 step (locked): role + Terms aur Privacy ke 2 alag checkbox; Step 2: naam, phone +91, email + code verify, shehar; Cancel / Back (V3-2, Common p3) (1.7: bana, tests pass, owner OK 16/12/2026)
- [x] 17. Ek account = ek role hamesha; registration par 5 role (Customer, Broker, Builder, Developer, Vendor); Super Admin / Staff account sirf andar se banta hai (Common p3, Client-11) (1.7: bana, tests pass, owner OK 16/12/2026)
- [x] 18. Sahmati (consent) ka record database me: kisne, kab, kaunsa version; policy badle tab dobara sahmati (V3-2) (1.7: record bana; 1.9: dobara sahmati ki screen bani, tests pass, owner OK 17/12/2026)
- [x] 19. Phone +91 format me save, ek number sirf ek account par (V5-20) (1.7: bana, number encrypted, tests pass, owner OK 16/12/2026)
- [x] 20. Ek insaan ek demo ki pehchaan: Gmail dot/plus normalise, temporary email domain band, device ki pehchaan save (V5-21) (1.7: bana + ek demo ki jaanch, tests pass, owner OK 16/12/2026)
- [ ] 21. Captcha Service (adapter wala): Cloudflare Turnstile ON, Google reCAPTCHA adapter backup (band); login, registration, inquiry par (V5-24 "Bot aur scraping", V5-25) (1.4: service + OTP par laga, owner OK 15/12/2026; line tab tick jab login 1.5, registration 1.7, inquiry Part 4/3 me)

**Account aur suraksha**
- [x] 22. Roles aur permission ka base: har request par server check (no IDOR) + database row-level security (P1 RBAC, V5-24 "Doosre ka data") (1.2: database row-level security bani, 10 tests pass; server check login ke saath 1.5 me; server check har route par + deny-by-default test (1.5-1.12), owner OK 19/12/2026)
- [x] 23. 2FA (authenticator code): Super Admin aur staff ke liye hamesha ON; member ke liye Settings se khud ON (V4-10, V5-23) (1.10: bana + role-wise ON ka andar ka niyam, tests pass, owner OK 17/12/2026. Role-wise switch ki screen Part 10 line 21)
- [x] 24. Device lock: business roles 1 phone + 1 computer, customer 2 device, admin/staff 1+1; naye phone par purana auto logout + "Aap nahi the?" lock link + Super Admin alert (V5-23) (1.10: bana, tests pass, owner OK 17/12/2026: Google + authenticator se doosre browser me login, pehla turant logout. Super Admin ko alert abhi audit log me, screen Part 10)
- [x] 25. Account state screens: "Demo: X din baaki" banner, Pending screen (Call + WhatsApp), Block screen; demo khatam par seedha plan screen ka raasta (Common p3, V5-22) (1.8: bana, tests pass, owner OK 17/12/2026; plan + payment Part 11; support number Render me set)
- [x] 26. Har role ka apna dashboard shell (locked): side menu, neeche max 5 tab, Back / Home, logout laal patti (Common p3-4, Client-11) (1.8: bana, tests pass, owner OK 17/12/2026)
- [x] 27. Settings (locked): profile edit, language, theme, "kaun se device par logged in" + sab jagah se logout, apna data download request, account delete (phone + email + 6 ank code, request Super Admin ko, account turant band) (Common p3, V3-2, V5-24) (1.9: bana, tests pass, owner OK 17/12/2026. 1.11e: email badalna (purane + naye email par code, purane par lock alert, audit) bana, tests pass, owner OK)
- [ ] 28. Terms aur Privacy Policy page (locked text, 3 bhasha, DPDP 2023, "Aangan zimmedar nahi" clause) (V3-2, V4-7, Web p2) (1.9: /terms + /privacy page bane, tests pass; company ka naam / address / contact owner khud Edit Terms & Privacy me bhar sakta hai; owner ne page dekhe; company details aane par done)
- [x] 29. PWA: install (Add to Home Screen), app-shell cache, silent auto-update, "Naya update tayyar", min-version check, kharab version band switch (Common p4, V5-19) (1.11: bana, tests pass, staging Live 1ff5a15, 48 / 48; owner OK 17/12/2026 (4 test). Kharab version band: abhi hosting setting APP_MIN_BUILD / APP_BLOCKED_VERSIONS, Super Admin screen Part 10; owner OK 19/12/2026 (poora QA))
- [x] 30. (1.11: 404 / error + Error ID / offline page bane, owner OK 17/12/2026. 1.12: CSP + headers, request ID, Sentry (DSN owner se baaki), audit log base, logs me personal data nahi; tests pass, owner OK) Error / 404 / offline page, "Kuch galat ho gaya" screen, toast, form validation insaani bhasha me; security headers (CSP, HSTS), CORS, rate limit, Sentry alert, audit log ka base, logs me personal data nahi (Common p4, V5-24; owner ne sab test kiya 19/12/2026; Sentry: owner ne 19/12/2026 ko API (Render SENTRY_DSN) aur website (Vercel NEXT_PUBLIC_SENTRY_DSN) dono ki key daali, server ne start par maani, website ka CSP Sentry ka address deta hai = done)
- [ ] 31. Live sync (owner rule 17/12/2026, CLAUDE.md section 20): zaroori events (logout / logout all, account lock, device lock, plan expiry, role badalna) turant sab khule devices par bina refresh; kuch second me (badge, lead count, listing approve / reject, agreement status); baaki tab dobara active hone par refresh. Ek hi tareeka (SSE / WebSocket + Redis pub/sub) background queue ke saath, Hostinger par. 1.12: live line bani (SSE /api/v1/live: logout everywhere, device lock, lock, delete turant; 'ready' ke baad 30 s check rukta hai; line girne par wapas); event bus abhi memory me, Redis 1 se zyada server par (SCALE-PLAN); har panel ke events us panel ke Part me (V5-10/11; 1.12 base owner OK 19/12/2026; har panel ke events us Part me)
- [ ] 32. Scale + advance security niyam (CLAUDE.md section 20, har phase ki Done checklist me): N+1 query-count test, central error handler + error ID, structured logs 30 din, deny-by-default + authz matrix test, response whitelist, strict CSP + headers, SSRF band, abuse limit (V5-24). Abhi bana: deny-by-default route test + error ID wala catch-all; 1.12: strict CSP, structured logs + request ID, idempotency route test; baaki (N+1 test, authz matrix) har naye module ke saath
- [x] 33. Security audit 1 (17/12/2026): OWASP Top 10, IDOR, auth / role, CORS, headers, secrets, npm audit; report Testing PDF me; bade fix ki list owner ko (Testing-Guide-2026-12-17-security-audit-1.pdf; owner OK 19/12/2026 (poora QA))
- [ ] 34. Scale niyam (owner rule 17/12/2026, CLAUDE.md section 21, docs/SCALE-PLAN.md): API stateless + Redis + alag worker, PgBouncer + cursor pagination + partition plan, SearchService ke peeche search, Cloudflare cache + CDN images, optimistic update, idempotency + timeout + retry + graceful degradation, speed budget CI (Lighthouse, page size, p95), har Part ke end par chhota load test, Part 12 par 50k. Part 1 me: doc + niyam bane; 1.12: timeout + safe retry, idempotency key, speed budget CI (API p95 + phone Slow 4G page test) bane; baaki har Part me

---

## Part 2: Super Admin (basic) - 26 / 29
(Owner 19/12/2026: reserved purana email free karne ka button bhi yahan, line 23. Owner 18/12/2026: member ke phone badalne ki request ki approval screen yahan: 90 din me ek baar, purana number demo ke liye "use ho chuka", record + paid ka nishaan. PDF me nahi tha, owner ne jodha.)

- [ ] 1. Analytics dashboard: total user, listing, lead, income (P1 Dashboard) (2.7: member wala hissa bana 24/12/2026, owner OK 24/12/2026; listing Part 3, lead / income Part 10) (Phase 3.4: Listings card 3.4 me bana, owner OK 25/12/2026)
- [x] 2. "Aaj kya karna hai" card: approve wali listing, complaint, demo khatam hone wale (P1 Dashboard) (2.7: naye account, RERA, phone badalna, demo khatam: bana 24/12/2026, owner OK 24/12/2026; listing Part 3, complaint Part 9 / 10) (Phase 3.4: nayi listing 3.4 me bani, owner OK 25/12/2026) (9.11: ticket aur complaint, owner OK 30/12/2026)
- [x] 3. Global search: naam, phone, listing, kuch bhi (P1 Dashboard) (2.7: bana, owner OK 24/12/2026; listing us din judegi jab listing banegi, Part 3) (Phase 3.4: listing 3.4 me bani, owner OK 25/12/2026)
- [x] 4. Sab members ki list (role-wise, Customer ke andar Buyer/Seller/Rent/Farmer/Industry) (P1 Members) (2.1: list + role filter bana, 22/12/2026 se V5-33 wala design, owner OK 23/12/2026; Customer ke prakaar 3.1 me bane, owner OK 25/12/2026)
- [x] 5. Member verification status: Email OTP (abhi); Phone OTP (future, Master Control se ON) (P1 Members) (2.1: bana, owner OK 23/12/2026)
- [x] 6. RERA badge: member RERA number daale, admin check karke de (P1 Members) (2.6: bana, owner OK 24/12/2026)
- [x] 7. Member ko active / suspend / block (P1 Members) (2.1: bana, owner OK 23/12/2026)
- [x] 8. Bulk actions: kai members ya listing ek saath approve / reject / block (P1 Members) (2.1: Approvals me "Approve selected" bana; 2.2: Members me kai ek saath Reject / Suspend / Block bana 23/12/2026, owner OK 23/12/2026; listing Part 3) (Phase 3.4: listing ka approve / reject 3.4 me bana, owner OK 25/12/2026)
- [x] 9. Force logout, session reset, saare device logout; duplicate account merge; listing ka owner badalna (P1 Members, V5-23) (2.2: logout, sab device logout, duplicate merge bana 23/12/2026, owner OK 23/12/2026; listing ka owner Part 3) (Phase 3.4: listing ka owner badalna 3.4 me bana, owner OK 25/12/2026)
- [x] 10. Demo Mode ON / OFF poore platform ke liye; default din 3/7/10/15/30/custom (P1 Demo) (2.3: bana, owner OK 24/12/2026)
- [x] 11. Role-wise demo din; ek member ke liye alag din (do, badhao, kam karo, band karo, Active karo); priority member > role > global (P1 Demo) (2.3: bana, owner OK 24/12/2026)
- [ ] 12. Demo kab shuru (registration / approval), full ya limited access; khatam par lock ya read-only; default badle to sirf naye par, Bulk apply preview + confirm (P1 Demo) (2.3: kab shuru, sirf naye par, Bulk apply: bana, owner OK 24/12/2026; khatam par plan screen, V5-22; "limited access" aur "read-only" ka sawaal owner se)
- [x] 13. Demo Invite Link / Code: role, din, kitni baar, expiry (P1 Demo) (2.3: bana, owner OK 24/12/2026)
- [ ] 14. Demo Manager: chalu, 3 din me khatam, expired, pending; demo se paid conversion (P1 Demo) (2.3: bana, owner OK 24/12/2026; asli paid ginti Part 11 ke saath, abhi "demo ke baad Active")
- [x] 15. Demo OFF ho to naya member Pending + approval queue (P1 Demo) (2.1: approval queue bani; ON / OFF switch 2.3 me) (2.3: ON / OFF switch bana, owner OK 24/12/2026)
- [x] 16. Shak wala account (ek demo niyam): approval list me laal nishaan + kaaran, faisla Super Admin ka (V5-21) (2.1: bana, owner OK 23/12/2026)
- [x] 17. Listing approval queue (manjoor / namanjoor); naye member ki listing approval ke baad live (P1 Listing) (3.4: bana, owner OK 25/12/2026)
- [x] 18. Master data: category, shehar, vistar, vendor category add / hataana bina code badle (Junagadh pehla shehar) (P1 Master data, V3-1) (2.6: bana, owner OK 24/12/2026; form aur search in list ko Part 3 se lenge)
- [x] 19. Staff roles (Admin/Manager, Verification Officer, Support Agent, Content/Marketing, Finance, Analyst) + staff users ki list aur management (P1 RBAC) (2.5: bana, owner OK 24/12/2026; saath me phone badalne ki approval)
- [x] 20. Naye role khud banana, har role ko permission, data scope apna / company / sab (P1 RBAC) (2.5: bana, owner OK 24/12/2026; scope aur baaki permission ka asar staff panel me bana, owner OK 30/12/2026)
- [x] 21. Security settings: 2FA role-wise ON/OFF switch, role-wise device limit (V5-23) (2.4: bana, owner OK 24/12/2026)
- [x] 22. Activity / Audit log page: kisne kya badla (P1 Security, V5-24) (2.4: bana, owner OK 24/12/2026; saath me doosra Super Admin jodna)
- [x] 23. Reserved purana email free karna (members screen): sirf Super Admin, wajah + 2FA + change log; free hone ke baad bhi doosra free demo nahi (owner rule 19/12/2026; reserve karna 19/12/2026 bana; free + wapas dena 2.2 me bana 23/12/2026, owner OK 23/12/2026)
- [x] 24. 2FA wapas paana: backup codes (8-10 ek-baar-wale code, 2FA lagate waqt) + Super Admin kisi member ka 2FA reset (wajah + 2FA + audit log) (owner haan 21/12/2026) (2.2: bana 23/12/2026, owner OK 23/12/2026)
- [x] 25. Page number + ek page par 10 / 20 / 50 / 100 record, yaad rahe, server bhi jaanche (V5-35) (2.1: Members + Approvals me bana, owner OK 23/12/2026; baaki panel apne Part me)
- [x] 26. Terms / Privacy Super Admin khud badle: 3 bhasha, preview, purane version ka record, members se dobara sahmati (2.2a, owner OK 23/12/2026)
- [x] 27. Terms / Privacy: Super Admin sirf English likhe (Hindi / Gujarati apne aap) ya teeno bhasha khud likhe; publish par dobara poochna ya chhota sudhar (owner haan 23/12/2026; 2.2b, owner OK 23/12/2026; asli Google translation key aane par jaanchi jaayegi)
- [x] 28. Super Admin aur staff: 30 minute baad logout ki jagah lock screen, sirf authenticator code se khule; 12 ghante / 5 galat code / browser band = poora login (owner haan 25/12/2026; 2.9: bana, owner OK 25/12/2026)
- [x] 29. "Switch panel": Super Admin har role ka panel nishaan wale test account se asli tarah chalaye, bina 7 email ke; launch par band ho sake (owner haan 25/12/2026; 2.9: bana, owner OK 25/12/2026)

---

## Part 3: Customer panel - 36 / 41

Part 3 ke phase (line number neeche ki list ke; tay 25/12/2026):
- 3.1 (bana, owner OK 25/12/2026; PR #152, staging 6b1138e Live, 118 / 118 pass) Shuruaat: BUY / SELL / RENT switch, onboarding: line 1, 2 (+ Part 2 line 4: customer ke prakaar)
- 3.2 (bana, owner OK 25/12/2026; PR #154, staging 68e1f96 Live, 120 / 120 pass) Property daalna, step by step: line 3, 7, 8, 9, 14
- 3.3 (bana, owner OK 25/12/2026; PR #156, staging b15008f Live, 120 / 120 pass) Photo, video, PDF, map par jagah: line 4, 5, 6
- 3.4 (bana, owner OK 25/12/2026; PR #158, staging eb18a0b Live, 128 / 128 pass) Approve se Live tak: Super Admin approve / reject, 60 din, 15 din ka sawaal, Sold, free limit 3, khud becho: line 10, 11, 12, 13, 26 (+ Part 2 ki listing wali line 1, 2, 3, 8, 9, 17 aur dashboard ka Listings card)
- 3.5 (bana, owner OK 25/12/2026; PR #160, staging ab9407b Live, 130 / 130 pass) Kiraye par dena, Kisan Mode, Industry: line 29, 32, 33
- 3.5a (bana, owner OK 25/12/2026; PR #163, staging af5f31c Live, 130 / 130 pass; owner ki list: DECISIONS.md "Owner, 25/12/2026: his test of the night"): Add property form naya dhaancha, "?" madad, video 4 minute + Super Admin setting, free limit / draft ka card, kiraye wali seedha Live, Skip hatana, arrow transparent: line 2, 3, 5, 13. Doosri list (25/12/2026, phone test ke baad; PR #165, staging a434aed Live, 130 / 130 pass; DECISIONS.md "his test of 3.5a, second list"): saare sawaal khule, Next / Back aur arrow page ke ant me, draft poora hatao, samay se greeting
- 3.5b (bana, owner OK 25/12/2026; PR #171, staging 50a745b Live, 134 / 134 pass) Map: search bar, sahi location, Super Admin me "Map provider" switch (Ola Maps / Google / Free): line 4. Owner se: Ola Maps ki key (bina key Free map chalta hai)
- 3.6 (bana, owner OK 25/12/2026; PR #173, staging 60705ce Live, 142 / 142 pass) Property dhoondhna: search, filter, property ka page, favorites, haal me dekhi: line 15, 16, 17, 18, 21 (+ 12 ka "Sold" page, 32 ka kharidna)
- 3.7 (bana, owner OK 25/12/2026; PR #175, staging 6b5c30c Live, 148 / 148 pass) Sampark: Call / WhatsApp, poochhtaachh, site visit, rozana limit: line 19, 20, 25, 39 (+ 26 ka lead)
- 3.8 (bana, owner OK 25/12/2026; PR #177, staging 8097238 Live, 166 / 166 pass) Madad: apni zaroorat, loan, shikayat + rating, rent agreement, referral, plan / help: line 22, 23, 24, 30, 36, 37
- 3.9 (bana, owner OK 25/12/2026; PR #179, staging f971a48 Live, 180 / 180 pass) Broker aur samjhaute: line 27, 28, 31, 34, 35 (broker ki taraf ka hissa Part 5 me poora)
- 3.10 (aakhri; bana, owner OK 25/12/2026; PR #181, staging bc105da Live, 182 / 182 pass) Offline, "Meri najdik", chhote sudhar, Customer ka dashboard: line 38, 40, 41
- 3.10a (bana, owner OK 25/12/2026; PR #183, staging bed1fb1 Live, 184 / 184 pass) Uske 25/12/2026 ke jawab: samjhaute ka record page (Part 10 line 19 ka pehla hissa), 6 test khate aur 15 test property, title ke paas Back teer har panel me

**Mode aur onboarding**
- [x] 1. Upar BUY / SELL / RENT switch; ek login, ek dashboard (P5 Mode switch) (3.1: bana, owner OK 25/12/2026)
- [x] 2. Onboarding: aap kaun ho, shehar, phone; pehli baar guided start "Step 2 / 4" + Skip (P5, Common p4) (3.1: bana, owner OK 25/12/2026) (3.5a: Skip hata, phone se Back, shehar khud likhna: bana, owner OK 25/12/2026)

**Property daalna (common listing tools)**
- [x] 3. Step-by-step Add Property wizard, draft autosave, edit, duplicate (Common p3) (3.2: bana, owner OK 25/12/2026) (3.5a: form ka naya dhaancha, "?" madad: bana, owner OK 25/12/2026)
- [x] 4. Photo / video upload (camera se seedha), Google Maps location, price (Common p3-4) (3.3: bana, owner OK 25/12/2026) (3.5b map search + provider switch: bana, owner OK 25/12/2026)
- [x] 5. Photo reorder, cover photo, logo watermark, photo + video compress (video 1 min), GPS location hatana (Common p3, V5-24) (3.3: bana, owner OK 25/12/2026) (3.5a: video 4 minute + setting: bana, owner OK 25/12/2026)
- [ ] 6. File niyam: sirf photo / video / PDF, size limit, virus scan, private files ke expiring signed link (V5-24 "Files") (3.3: niyam, private files, link bana, owner OK 25/12/2026; virus scanner BAAKI, apne server par, Part 12)
- [x] 7. Indian details: area units (sq ft, sq yard, sq m, vigha, guntha, acre), BHK, floor, lift, parking, maintenance (Common p3) (3.2: bana, owner OK 25/12/2026)
- [x] 8. Carpet / Built-up / Super built-up; disha + vastu; possession; ownership; gated society, suvidhayein, najdik school / hospital (Common p3) (3.2: bana, owner OK 25/12/2026)
- [x] 9. Description me phone number / link par rok ya admin review (Common p3) (3.2: rok bani, owner OK 25/12/2026)
- [x] 10. Listing validity (60 din), renew reminder, auto-expire (Common p3, V3-7) (3.4: bana, owner OK 25/12/2026; yaad dilana app ke andar, push / email Part 10)
- [x] 11. Har 15 din "Kya ye property abhi bhi available hai?" (Haan / Bik gayi); jawab na aaye to hide; "Last confirm: X din pehle" (V3-7) (3.4: bana, owner OK 25/12/2026)
- [x] 12. Sold / Rented mark: search se turant hatna; 30 din "Sold" page + "Isi jaisi property" (V3-6) (3.4 Sold, 3.5 Rented: bana, owner OK 25/12/2026; 30 din ka "Sold" page 3.6 me bana, owner OK 25/12/2026; public website par 4.4: bana, owner OK 26/12/2026)
- [ ] 13. Free listing ek tay limit tak; limit puri hone par paid plan upgrade (P5 Bechna) (3.4: bana, owner OK 25/12/2026; paid plan Part 11) (3.5a: draft kaaran ke saath, Home par card: bana, owner OK 25/12/2026)
- [x] 14. Seller: khud price, address + location, status Available / Offer under negotiation / Sold (P5 Bechna) (3.2: price, address + location bana, owner OK 25/12/2026; status 3.4 me bana)

**Kharidna aur Kiraya lena**
- [x] 15. Buy: ghar, flat, bungalow, dukan, office, kheti jameen, plot, industrial jameen, godown (P5 Kharidna) (3.6: bana, owner OK 25/12/2026)
- [x] 16. Search: budget, shehar, vistar (+ filters, sort) (P5 Kharidna, Common p4) (3.6: bana, owner OK 25/12/2026)
- [x] 17. Rent search: budget, Furnished / Semi / Unfurnished, Family / Bachelor filter (P5 Rent) (3.6: bana, owner OK 25/12/2026)
- [x] 18. Photo, video, location dekhna (P5 Kharidna) (3.6: bana, owner OK 25/12/2026)
- [x] 19. Call / WhatsApp: pehle login, phir inquiry -> daalne wale ke panel me Lead, phir number khulta hai (call masking) (V3-4, Common p3) (3.7: bana, owner OK 25/12/2026)
- [x] 20. Site visit booking (P5 Kharidna, P5 Rent dena) (3.7: bana, owner OK 25/12/2026)
- [x] 21. Favorites, recently viewed (P5 Kharidna, Common p4) (3.6: bana, owner OK 25/12/2026)
- [x] 22. Apni requirement post karna + My Requirements (P5 Kharidna, Common p3) (3.8: bana, owner OK 25/12/2026)
- [x] 23. Loan ki suvidha: sirf jaankari / sampark + Aangan line (P5 Kharidna, V4-7) (3.8: bana, owner OK 25/12/2026)
- [x] 24. Fake listing report (naya kaaran "Ye property bik chuki hai"); rating aur review (Common p3, V3-7) (3.8: bana, owner OK 25/12/2026)

**Bechna / Kiraye pe dena**
- [x] 25. Kharidar / kirayedar ki poochhtaachh dekhna + seedha sampark; status New / Contacted / Closed, notes, auto-reply, spam limit (P5 Bechna, Common p3) (3.7: bana, owner OK 25/12/2026)
- [x] 26. Khud becho: approve ke baad Public, lead seedha malik ko (V3-5) (3.4: khud daalna, approve, Live bana, owner OK 25/12/2026; lead 3.7 me bana, owner OK 25/12/2026)
- [ ] 27. "Broker se becho / kiraye do": sirf city + area ke broker, 10 per page, rotation, top 2 Featured, hide niyam, naam se search (V3-5, V4-8) (3.9: bana, owner OK 25/12/2026; area se chunna 5.1 me bana, owner OK 26/12/2026; Featured 11.9: bana, owner ka test baaki)
- [x] 28. Malik -> Broker samjhauta (brokerage, validity, exclusive, shartein) (V4-2) (3.9: bana, owner OK 25/12/2026)
- [x] 29. Rent dena: deposit + rent, kise dena (family / bachelor / company), status Available / Rent pe di (P5 Rent dena) (3.5: bana, owner OK 25/12/2026)
- [x] 30. Rent agreement + e-stamp madad, tenant police verification form, Aangan line (P5 Rent dena, V4-7) (3.8: bana, owner OK 25/12/2026)
- [x] 31. Broker ke through rent deal (P5 Rent dena) (3.9: bana, owner OK 25/12/2026)

**Kisan Mode aur Industry**
- [x] 32. Kisan Mode: kheti jameen kharid-vechan, survey number + 7/12 PDF, paani ka source, road access, vigha/guntha/acre, sabse kam fields bada button (P5 Farmer) (3.5: bana, owner OK 25/12/2026; kharidna 3.6 me bana, owner OK 25/12/2026)
- [x] 33. Industry: factory / godown / jameen, plot / shed size, built-up, bijli load, paani, NA / GIDC / zone, bechna ya kiraya, truck access (P5 Industry) (3.5: bana, owner OK 25/12/2026)

**Baaki**
- [x] 34. "Mere liye listing daalo" (broker / parivaar) + malik ki pushti samjhauta (P5 Extra, V4-2) (3.9: bana, owner OK 25/12/2026)
- [x] 35. "Mere samjhaute": Intezaar / Bheje hue / Chaalu / Purane (V4-6) (3.9: bana, owner OK 25/12/2026)
- [ ] 36. Referral reward points (Common p3) (3.8: ginti bani, owner OK 25/12/2026; inaam Part 11)
- [ ] 37. Profile aur Settings, Plan upgrade, Help (P5 Extra) (3.8: bana, owner OK 25/12/2026; plan kharidna Part 11)
- [x] 38. PWA: offline me pehle dekhi aur save ki property, "Meri najdik" search, WhatsApp share, Lite mode (Common p4) (3.10: bana, owner OK 25/12/2026)
- [x] 39. Rozana limit: listing aur inquiry (V5-24) (3.7: bana, owner OK 25/12/2026)
- [x] 40. Delete se pehle confirmation + Undo; khaali screen par bada button (Common p4) (3.10: bana, owner OK 25/12/2026)
- [x] 41. Dashboard (is Part ka aakhri phase): locked design jaisa, sirf asli data, bane hue feature ke card (owner rule 22/12/2026) (3.10: bana, owner OK 25/12/2026)
- (Baad ke phase me, abhi nahi: Saved search alert, property comparison (P5); in-app chat (Common))

---

## Part 4: Public Website - 23 / 24
Part 4 ke phase (line number neeche ki list ke; design = `design-reference/Website-LOCKED.dc.html`; tay 25/12/2026, owner ki "haan" 25/12/2026, saare 6 ek saath; rules: DECISIONS.md "Raat ka kaam: Part 4 public website"):
- 4.1 Home aur dhaancha: header, footer, bhasha, theme, bade picture-button, 3 kaaran, search box, nayi property, How it works, About, Contact, cookie: line 1, 2, 18, 19, 20, 21
- 4.2 Search aur list: Kharidna / Kiraya, budget, shehar, vistar, pincode, "Aur filter", sort, page number, sirf Live wali, chhodi hui neeche: line 4, 5, 7, 12, 14 (jameen) + 6 ki list
- 4.3 Map view: map par property (andaazan jagah, 500 m), list / map ka switch: line 6
- 4.4 Property ka page bina login: photo, video, daam, share, "Isi jaisi", Sold 30 din, "Last confirm", Aangan line; WhatsApp par link ki photo: line 8, 9, 11 (+ Part 3 line 12)
- 4.5 Login ke baad sampark: Call / WhatsApp / Save dabao -> login ya registration -> wahi property par wapas, number khule; roz ki limit, data chori par rok: line 10, 22, 23
- Owner ke test ke liye: Switch panel ka test khata khula ho to website usi browser me test property dikhaye; bina login / asli member ko kabhi nahi (4.1 se)
- 4.6 Speed, cache, Google par dikhna, aakhri jaanch: line 24 (Google launch par: hosting me `SITE_INDEX=on`)
- 4.7 Owner ke 3 badlav (26/12/2026): app kya kholta hai, property ka ek hi look sab panel me, neeche wala kaala message hamesha ek line (bana, owner OK 26/12/2026)
- Apne panel ke saath, ab nahi (data hi nahi hai): line 3 banner / event / featured (Part 10, 11), 13 project (Part 6), 14 township (Part 7), 15 profile (Part 5, 6, 8), 16 vendor list (Part 8), 17 events (Part 10). Tab tak unka button band ya "Jald aa raha hai".

(Footer link "Install Aangan app" from the locked website: shown only when the browser offers the install, uses `lib/install.ts`; owner 18/12/2026.)

- [x] 1. Home: ek line me platform; bade picture-button (kharidna / bechna / kiraya / broker / builder / dukan-service) (Web Home) (4.1: bana, owner OK 26/12/2026)
- [x] 2. Home: 3 kaaran icon (listing free, verified log, seedha Call / WhatsApp) (Web Home) (4.1: bana, owner OK 26/12/2026)
- [x] 3. Home: Super Admin control wale banner, events, featured listing (Web Home) (banner 7.11 me bana, owner OK 28/12/2026; 10.13: events aur Featured bhi bane, owner OK 31/12/2026)
- [x] 4. Bada search box + filters: Kharidna / Kiraya, shehar, budget, type; "Aur filter" (Web Search) (4.2: bana, owner OK 26/12/2026)
- [ ] 5. Search by budget, shehar, vistar, pincode, rajya, jilla, taluka, gaam (Web Search) (4.2: pincode sirf tab mile jab malik ne pate me likha ho; rajya, jilla, taluka doosre shehar ke saath)
- [x] 6. List view + Map view (lazy load), sort (newest, price, verified pehle), pagination (Web Search) (4.3: bana, owner OK 26/12/2026)
- [x] 7. Sirf Public + approved + expire nahi hui listing dikhe (V3-3) (4.2: bana, owner OK 26/12/2026)
- [x] 8. Property detail: gallery (swipe, zoom), video, location, price, details, Call + WhatsApp, share, similar, price history (Web Search) (4.4: bana, owner OK 26/12/2026)
- [x] 9. Detail page par Aangan line (keemat, token, booking, kiraya, deposit buyer-seller ke beech) (V4-7) (4.4: bana, owner OK 26/12/2026)
- [x] 10. Number aur poora pata seedha nahi (call masking); Call / WhatsApp par login phir lead (V3-3, V3-4) (4.5: bana, owner OK 26/12/2026)
- [x] 11. Sold listing: 30 din "Sold" tag + "Isi jaisi property", phir page band; "Last confirm: X din pehle" (V3-6, V3-7) (4.4: bana, owner OK 26/12/2026)
- [x] 12. Purani listing chhodne wale ki listing search me neeche (V3-7) (4.2: bana, owner OK 26/12/2026)
- [x] 13. Project detail page (builder) (Web Search) (6.3: bana, owner OK 27/12/2026)
- [x] 14. Land / Township listing (Web Search) (4.2: jameen; 7.4: township aur plotting ki list; owner OK 27/12/2026)
- [x] 15. Builder, Broker, Vendor public profile; "Itni property biki" count (Web Profiles, V3-6) (broker ka hissa 5.1 me bana, owner OK 26/12/2026; Builder ka hissa 6.1 aur 6.9 me bana, owner OK 27/12/2026; Vendor ka hissa 8.1 me bana 29/12/2026, owner OK 29/12/2026)
- [x] 16. Vendor directory: category + shehar (Web Profiles): 8.1 me bana 29/12/2026, owner OK 29/12/2026
- [x] 17. Events / Expo / seminar list (Web Profiles) (10.13: bana: website ka Events page aur har event ka page; tests pass, owner OK 31/12/2026)
- [x] 18. How it works (3 step, pictures) (Web Baaki) (4.1: bana, owner OK 26/12/2026)
- [x] 19. About aur Contact (Web Baaki) (4.1: bana, owner OK 26/12/2026)
- [x] 20. Privacy Policy, Terms, Cookie consent (Web Baaki, Common p4) (4.1: bana, owner OK 26/12/2026)
- [x] 21. 404 aur Offline page (Web Baaki) (4.1: bana, owner OK 26/12/2026)
- [x] 22. Global search, favorites, recently viewed (Common p4) (4.5: bana, owner OK 26/12/2026)
- [x] 23. Anti-scraping: phone sirf login ke baad aur din ki limit, "sab download" kahin nahi, demo me din ki limit (V5-24, V3-11) (4.5: bana, owner OK 26/12/2026)
- [x] 24. Speed: pehli baar 1-2 sec (4G), har screen 0.5 sec se kam; WebP/AVIF, CDN, cache (V4-10) (4.6: bana, owner OK 26/12/2026)

---

## Part 5: Broker panel - 33 / 34
Part 5 ke phase (line number neeche ki list ke; tay 26/12/2026, saare 9 ek saath jab owner master prompt bheje; rules: DECISIONS.md "Raat ka kaam: Part 5 Broker panel"):
- 5.1 Broker ki profile: photo, naam, office, experience, area; website par uska public page ("Itni property biki") aur Directory ke Brokers; "Broker se becho" me area se chunna; menu aur Switch panel me Broker "Ready": line 1 (+ Part 3 line 27 ka area, Part 4 line 15 ka broker hissa)
- 5.2 Property daalna: broker ka form (bechna / kiraya; apni ya malik ki), pincode ka sawaal, "My property", ek look: line 2
- 5.3 Grahak aur lead: grahak ki list, follow-up reminder, malik se sampark, WhatsApp, site visit, status, notes, ready jawab: line 4, 5, 6, 8
- 5.4 Deal aur commission: kharid / vechan / rent deal, pipeline, commission tracker, calculator, rent brokerage: line 3, 7, 9, 10, 12
- 5.5 Private diary: contacts, property, notes / reminder, files, import, Excel download, suraksha: line 13, 14, 15, 16, 18, 19
- 5.6 Broker se broker: samjhauta engine (3.9 me bana) ka broker wala hissa poora, naam / ID se property dena, malik ka number aage nahi, WhatsApp link: line 20, 21, 22, 23, 24, 25, 26, 30, 31
- 5.7 Broker Network: property daalna, shartein, Interested, manjoori, access, private se ek click, demo me jhalak: line 17, 27, 32
- 5.8 Grahak ka hak aur referral: zaroorat doosre broker ko, grahak registration, dusre broker ko invite: line 11, 28, 29
- 5.9 Reports, dashboard, aakhri jaanch, ek QA list: line 33, 34
- Ab nahi: plan kharidna aur referral ka inaam (Part 11), "Broker Private Data dekhna" ka switch (Part 10), Excel se bulk property (baad me).

**Profile aur listing**
- [x] 1. Broker profile: photo, naam, office, experience (P4 Profile): 5.1 me bana 26/12/2026, owner OK 26/12/2026
- [x] 2. Property upload: ghar, flat, plot, jameen (common listing tools) (P4 Profile): 5.2 me bana 26/12/2026, owner OK 26/12/2026
- [x] 3. Kharid / vechan / rent deals (P4 Profile): 5.4 me bana 26/12/2026, owner OK 26/12/2026

**Lead aur deal**
- [x] 4. Customer lead + follow-up reminder (P4 Lead): 5.3 me bana 26/12/2026, owner OK 26/12/2026 (phone par notification Part 10 me)
- [x] 5. Malik se sampark, WhatsApp seedha sampark (P4 Lead): 5.3 me bana 26/12/2026, owner OK 26/12/2026
- [x] 6. Site visit booking (P4 Lead): 5.3 me bana 26/12/2026, owner OK 26/12/2026
- [x] 7. Deal pipeline (deal kis stage me) (P4 Lead): 5.4 me bana 26/12/2026, owner OK 26/12/2026
- [x] 8. Inquiry status, notes, auto-reply template (P4 Lead): 5.3 me bana 26/12/2026, owner OK 26/12/2026

**Commission aur referral**
- [x] 9. Commission tracker: apna %, apna hisaab (sirf record) (P4 Commission, V4-7): 5.4 me bana 26/12/2026, owner OK 26/12/2026
- [x] 10. Brokerage / commission calculator (P4 Commission): 5.4 me bana 26/12/2026, owner OK 26/12/2026
- [x] 11. Referral system (dusre dalal ko) (P4 Commission): 5.8 me bana 26/12/2026, owner OK 26/12/2026 (points ka inaam Part 3 line 36 me ginta hai, Part 11)
- [x] 12. Rent deal brokerage (1 mahine ka rent) + Aangan line (P4 Baaki, V4-7): 5.4 me bana 26/12/2026, owner OK 26/12/2026

**Mera Private Data**
- [x] 13. Private Contacts (P4 Private): 5.5 me bana 26/12/2026, owner OK 26/12/2026
- [x] 14. Private Property Notes / Listing (search me nahi) (P4 Private): 5.5 me bana 26/12/2026, owner OK 26/12/2026
- [x] 15. Private Notes aur Reminders (P4 Private): 5.5 me bana 26/12/2026, owner OK 26/12/2026 (phone par notification Part 10 me)
- [x] 16. Private Files (P4 Private): 5.5 me bana 26/12/2026, owner OK 26/12/2026
- [x] 17. Ek click me private -> Public ya Broker Network (P4 Private): 5.7 me bana 26/12/2026, owner OK 26/12/2026
- [x] 18. Contacts import (phone / Excel) + apna data Excel download (P4 Private): 5.5 me bana 26/12/2026, owner OK 26/12/2026
- [x] 19. Private data encrypted; sirf broker ko; Support / dusre broker ko kabhi nahi (server + database dono jagah) (P4 Private, V3-10): 5.5 me bana 26/12/2026, owner OK 26/12/2026

**Samjhauta (Agreement) system - engine**
- [x] 20. Samjhauta engine: card, preview, 2 checkbox, Aangan fixed line, Bhejo / Waapas lo (V4-1, V4-3): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 21. Receiver window: jhalak, shartein, 2 checkbox, Sweekaar / Badlaav maango / Asweekaar, confirm popup (V4-4): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 22. Status machine: Pending, Counter, Chaalu, Rejected, Expired, Withdrawn, Ended; roz ka expiry job (V4-5, V4-6): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 23. Append-only record, har version, har click ka samay; dono ko PDF copy; Super Admin record me entry (V4-6): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 24. Share access backend par sirf "Chaalu" + same version par; band karte hi access hate (V4-6): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 25. "Mere samjhaute": Intezaar / Bheje hue / Chaalu / Purane + badge count (V4-4, V4-6): 5.6 me bana 26/12/2026, owner OK 26/12/2026

**Broker Network**
- [x] 26. Broker -> Broker share / transfer (naam / ID se) samjhaute ke saath (P4 Network, V4-2): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 27. Broker Network me property: shartein pehle se, Interested -> accept -> owner approve / auto-approve; access option: sabke liye / har request manjoor / max 5 (V3-9, V4-2): 5.7 me bana 26/12/2026, owner OK 26/12/2026
- [x] 28. Grahak requirement dusre broker ko (samjhauta) (P4 Network, V4-2): 5.8 me bana 26/12/2026, owner OK 26/12/2026
- [x] 29. Grahak registration: pehle register karne wale ka grahak; "Ye grahak pehle se X ne register kiya hai" (V3-9): 5.8 me bana 26/12/2026, owner OK 26/12/2026
- [x] 30. Private property share par malik ka number aage nahi jaata; poori history record (P4 Network, V3-9): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 31. WhatsApp share link: login ke baad product me khulta hai, poori details WhatsApp me nahi (P4 Network): 5.6 me bana 26/12/2026, owner OK 26/12/2026
- [x] 32. Demo me Broker Network sirf jhalak (count + 10-15 property bina pata / contact) (V3-11): 5.7 me bana 26/12/2026, owner OK 26/12/2026
- [ ] 33. Reports + Plan aur billing (P4 Baaki): 5.9 me bana 26/12/2026, owner OK 26/12/2026 (plan kharidna aur bill Part 11 me)
- [x] 34. Dashboard (is Part ka aakhri phase): locked design jaisa, sirf asli data, bane hue feature ke card (owner rule 22/12/2026): 5.9 me bana 26/12/2026, owner OK 26/12/2026
- (Baad ke phase me, abhi nahi: Bulk upload Excel / CSV (P4 Baaki))

---

## Part 6: Builder panel - 21 / 23
Part 6 ke phase (line number neeche ki list ke; plan 26/12/2026, saare 9 ek saath jab owner master prompt bheje; rules: DECISIONS.md "Raat ka kaam: Part 6 Builder panel"):
- 6.1 Company ki profile: logo, banner, RERA number + Verified, website par company ka page aur Directory ke Builders, menu aur Switch panel me Builder "Ready": line 1, 2 (+ Part 4 line 15 ka builder hissa)
- 6.2 Project banana: kadam-kadam form (naya / badalna), photo, video, brochure PDF, floor plan aur 3D design, Super Admin ki manjoori: line 5, 7, 8, 9
- 6.3 Units, daam aur website: flat / bungalow / dukan / office ke units, Available / Booked / Sold, price aur payment plan, website par project ka page: line 6, 10, 11 (+ Part 4 line 13)
- 6.4 Team: Owner / Manager / Sales, har ek ka apna account, kaun kya dekhe: line 3
- 6.5 Grahak aur sales: poochhtaachh ka dashboard, lead salesperson ko dena, site visit + calendar: line 16, 17, 18
- 6.6 Builder se broker: chune hue broker ko project / units samjhaute se, har unit par commission, WhatsApp link: line 12, 15
- 6.7 Sab brokers ko project: broker "Interested" -> builder ki manjoori, kis broker ne kitni lead / deal, commission record, demo me jhalak: line 13, 14, 22
- 6.8 Vendor aur promotion: vendor ke saath samjhauta (project ka kaam), project ka promotion: line 19, 21
- 6.9 Sales report, plan aur bill, dashboard, aakhri jaanch, ek QA list: line 4, 20, 23
- Ab nahi: plan kharidna aur promotion ka paisa (Part 11), vendor ka apna panel aur vendor ki list (Part 8), phone par notification (Part 10).
- Baad me (owner ka haan 27/12/2026, abhi nahi bana; ginti me nahi): har project ka apna RERA number + map par pin: Phase 7.3 me.

- [x] 1. Company profile, logo, banner (P2 Company): 6.1 me bana 27/12/2026, owner OK 27/12/2026
- [x] 2. RERA number + Verified badge (admin check) (P2 Company): 6.1 me bana 27/12/2026, owner OK 27/12/2026
- [x] 3. Team users: Owner / Manager / Sales (sirf apni lead); har member ka apna account (P2 Company, V5-23): 6.4 me bana 27/12/2026, owner OK 27/12/2026
- [ ] 4. Plan aur billing (P2 Company) (6.9: free din, kya khula hai aur bill ka page bana, owner OK 27/12/2026; plan kharidna aur asli bill Part 11)
- [x] 5. Create / Edit project wizard (P2 Project): 6.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 6. Flat, bungalow, dukan, office ki listing (P2 Project): 6.3 me bana 27/12/2026, owner OK 27/12/2026
- [x] 7. Brochure PDF upload (P2 Project): 6.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 8. Project photo aur video (P2 Project): 6.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 9. Floor plan aur 3D design (P2 Project): 6.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 10. Units inventory: Available / Booked / Sold (P2 Project): 6.3 me bana 27/12/2026, owner OK 27/12/2026
- [x] 11. Price aur payment plan (sirf jaankari + Aangan line) (P2 Project, V4-7): 6.3 me bana 27/12/2026, owner OK 27/12/2026
- [x] 12. Builder -> Broker samjhauta (project / units, har unit commission) (P2 Share, V4-2): 6.6 me bana 27/12/2026, owner OK 27/12/2026
- [x] 13. Sab brokers ko project; broker "Interested" -> builder approve (P2 Share, V4-2): 6.7 me bana 27/12/2026, owner OK 27/12/2026
- [x] 14. Kis broker ne kitni lead / deal; commission record (P2 Share): 6.7 me bana 27/12/2026, owner OK 27/12/2026
- [x] 15. WhatsApp share link (login ke baad product me) (P2 Share): 6.6 me bana 27/12/2026, owner OK 27/12/2026
- [x] 16. Customer inquiry dashboard (P2 Lead): 6.5 me bana 27/12/2026, owner OK 27/12/2026
- [x] 17. Lead assignment salesperson ko (P2 Lead): 6.5 me bana 27/12/2026, owner OK 27/12/2026
- [x] 18. Site visit booking + calendar (P2 Lead): 6.5 me bana 27/12/2026, owner OK 27/12/2026
- [ ] 19. Project advertisement / promotion (P2 Lead) (6.8: project ka link bhejna bana, owner OK 27/12/2026; paid "Featured" jagah 11.9: bana, owner ka test baaki)
- [x] 20. Sales report aur customer lead (P2 Lead): 6.9 me bana 27/12/2026, owner OK 27/12/2026
- [x] 21. Builder -> Vendor samjhauta; project ke liye vendor chunna (V4-2, P6 Jodne ke feature): 6.8 me bana 27/12/2026, owner OK 27/12/2026
- [x] 22. Demo me brokers list sirf jhalak; share sirf 1-2 broker; "Mere samjhaute" (V3-11, V4-6): 6.7 me bana 27/12/2026, owner OK 27/12/2026
- [x] 23. Dashboard (is Part ka aakhri phase): locked design jaisa, sirf asli data, bane hue feature ke card (owner rule 22/12/2026): 6.9 me bana 27/12/2026, owner OK 27/12/2026

---

## Part 7: Developer panel - 17 / 18
Part 7 ke phase (line number neeche ki list ke; plan 27/12/2026, saare 9 ek saath jab owner master prompt bheje; rules: DECISIONS.md "Raat ka kaam: Part 7 Developer panel"):
- 7.1 Company: profile, logo, banner, RERA number + Verified, website par company ka page aur Directory ke "Builders" tab me, menu aur Switch panel me Developer "Ready": line 1
- 7.2 Land bank: apni jameen ka record, survey number, area, NA / TP / RERA, development permission ka status: line 2, 3, 4, 5
- 7.3 Project: township, plotting, commercial, residential; master plan; Super Admin ki manjoori. Saath me builder aur developer dono ke har project ka apna RERA number + map par pin (owner ka haan 27/12/2026): line 6, 7
- 7.4 Plot ka naksha: har plot ka number, size, status (Available / Booked / Sold); website par township / plotting project ka page: line 8 (+ Part 4 line 14)
- 7.5 Project kitna aage badha (sabko dikhe) aur project ke paise ka hisaab (sirf developer ko): line 9, 10
- 7.6 Document locker: 7/12, NA order, TP naksha; band tijori, sirf admin-verified log: line 14
- 7.7 Investor ki enquiry + project ka summary PDF; jameen malik ke saath partnership ki enquiry: line 11, 12
- 7.8 Jameen kharidne / bechne ki listing, "Mere samjhaute", saari enquiry ek jagah: line 13, 16
- 7.9 Reports, plan aur bill, dashboard, aakhri jaanch, ek QA list: line 15, 17
- Ab nahi: plan kharidna aur paid jagah (Part 11), Staff ka locker dekhna (Part 9), phone par notification (Part 10).
- 7.10 Developer se broker: apna project (ya kuch plot) aur apni bikau jameen broker ko samjhaute se, jaise builder deta hai (Phase 6.6): line 18. Owner ne 27/12/2026 ko "haan" kaha: Part 8 se pehle, nayi chat me. Phase 12.1a (test site Hostinger par) 28/12/2026 ko poora. 7.10 BANA 28/12/2026, owner OK 28/12/2026.
- 7.11 Owner ke 6 badlav (28/12/2026, "OK all done"): BANA 28/12/2026, tests pass, owner OK 28/12/2026: time AM / PM, keyboard khula to neeche ki patti gayab, website par ad banner + Super Admin ka Banner page (Part 4 line 3 aur Part 10 line 5 ka banner hissa), har role ka poora side menu, chhota back button, chhote icon. Poori list: DECISIONS.md "Phase 7.11: his 6 changes"

- [x] 1. Company profile; RERA number + Verified badge (P3 Company): 7.1 me bana 27/12/2026, owner OK 27/12/2026
- [x] 2. Land bank: jameen ki details (P3 Company): 7.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 3. Survey number aur area (P3 Company): 7.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 4. NA / TP / RERA jaankari (P3 Company): 7.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 5. Development permission status (P3 Company): 7.2 me bana 27/12/2026, owner OK 27/12/2026
- [x] 6. Township / plotting; commercial / residential project (P3 Project): 7.3 me bana 27/12/2026, owner OK 27/12/2026
- [x] 7. Master plan upload (P3 Project): 7.3 me bana 27/12/2026, owner OK 27/12/2026
- [x] 8. Plot-wise availability map (number, size, status) (P3 Project): 7.4 me bana 27/12/2026, owner OK 27/12/2026
- [x] 9. Project progress update (P3 Project): 7.5 me bana 27/12/2026, owner OK 27/12/2026
- [x] 10. Project financial overview (P3 Project): 7.5 me bana 27/12/2026, owner OK 27/12/2026
- [x] 11. Investor inquiry + investor ke liye project summary PDF (P3 Investor): 7.7 me bana 27/12/2026, owner OK 27/12/2026
- [x] 12. Land owner partnership inquiry + Aangan line (P3 Investor, V4-7): 7.7 me bana 27/12/2026, owner OK 27/12/2026
- [x] 13. Jameen kharid / vechan listing (P3 Investor): 7.8 me bana 27/12/2026, owner OK 27/12/2026
- [x] 14. Document locker (7/12, NA order, TP nakso): sirf admin-verified ko; encrypted, signed link (P3 Investor, V5-24): 7.6 me bana 27/12/2026, owner OK 27/12/2026
- [ ] 15. Reports; plan aur billing (P3 Investor) (7.9: reports, free din, kya khula hai aur bill ka page bana, owner OK 27/12/2026; plan kharidna aur asli bill Part 11)
- [x] 16. "Mere samjhaute" (jahan laagu) (V4-6): 7.8 me bana 27/12/2026, owner OK 27/12/2026
- [x] 17. Dashboard (is Part ka aakhri phase): locked design jaisa, sirf asli data, bane hue feature ke card (owner rule 22/12/2026): 7.9 me bana 27/12/2026, owner OK 27/12/2026
- [x] 18. Developer apna project ya jameen broker ko samjhaute se de, jaise builder (owner ka haan 27/12/2026, PDF ke baad joda): Phase 7.10 bana 28/12/2026, tests pass; owner OK 28/12/2026

---

## Part 8: Vendor panel - 17 / 19
Part 8 ke phase (line number neeche ki list ke; plan 28/12/2026, saare 8 ek saath jab owner master prompt bheje; rules: DECISIONS.md "Raat ka kaam: Part 8 Vendor panel"):
- 8.1 Dukan ka profile: naam, photo, address, samay; category aur kaam ka area; website par dukan ka page aur Directory me Vendors (category + shehar); Switch panel me Vendor "Ready": line 1, 2, 3 (+ Part 4 line 15 ka vendor hissa, line 16)
- 8.2 Saaman / service ki photo aur rate list; purane kaam ki photo aur video: line 4, 5
- 8.3 Customer ki poochhtaachh, Call aur WhatsApp button, map par jagah: line 6, 7, 8
- 8.4 Rating aur review; Verified badge (Super Admin manjoor kare): line 9, 10
- 8.5 Builder ke kaam ki request haan / na, "Mere samjhaute"; saath me developer bhi vendor ko kaam de aur project "sab brokers" ke liye khole (agar owner ke master prompt me "haan" likha ho): line 15, 17
- 8.6 Property ke saath "aapki najdiki service"; Home Setup Package: line 13, 14
- 8.7 Free din (demo) ke niyam, plan aur bill ka page: line 12, 16 (line 11 ka paid hissa Part 11)
- 8.8 Dashboard, aakhri jaanch, ek QA list: line 18
- 8.9 Broker, builder aur developer bhi dukaan se seedha poochh sakein (owner ka haan 29/12/2026): line 19. Bana 29/12/2026, owner OK 29/12/2026.
- Ab nahi: plan kharidna, paid / featured jagah (Part 11), seminar ke event (Part 10), phone par notification (Part 10).


- [x] 1. Categories Super Admin se (local advertiser, architect, interior, surveyor, plywood, electric, painter, appliances, furniture, tiles, paint, kheti machinery, solar) (P6 Categories): 8.1 me bana 29/12/2026, owner OK 29/12/2026
- [x] 2. Business profile: dukan ka naam, photo, address, samay (P6): 8.1 me bana 29/12/2026, owner OK 29/12/2026
- [x] 3. Category aur service area chunna (P6): 8.1 me bana 29/12/2026, owner OK 29/12/2026
- [x] 4. Product / service photo + rate list (P6): 8.2 me bana 29/12/2026, owner OK 29/12/2026
- [x] 5. Portfolio upload (photo, video) (P6): 8.2 me bana 29/12/2026, owner OK 29/12/2026
- [x] 6. Customer inquiry dashboard + Aangan line (vendor ka daam vendor-grahak ke beech) (P6, V4-7): 8.3 me bana 29/12/2026, owner OK 29/12/2026
- [x] 7. Call aur WhatsApp button (P6): 8.3 me bana 29/12/2026, owner OK 29/12/2026
- [x] 8. Google Maps location (P6): 8.3 me bana 29/12/2026, owner OK 29/12/2026
- [x] 9. Rating aur review (P6): 8.4 me bana 29/12/2026, owner OK 29/12/2026
- [x] 10. Verified badge (admin manjoor) (P6): 8.4 me bana 29/12/2026, owner OK 29/12/2026
- [ ] 11. Paid listing aur featured promotion (P6) (11.9: bana, tests pass, owner ka test baaki)
- [ ] 12. Plan aur billing (P6): 8.7 me bana 29/12/2026 (page, free din, bill ki jagah), owner OK 29/12/2026; plan kharidna Part 11
- [x] 13. Property dekhte waqt "aapki najdiki service" (P6 Jodne ke feature): 8.6 me bana 29/12/2026, owner OK 29/12/2026
- [x] 14. "Home Setup Package" (interior + furniture + electric + paint) (P6 Jodne ke feature): 8.6 me bana 29/12/2026, owner OK 29/12/2026
- [x] 15. Builder ki request (samjhauta) accept / reject (V4-2): 8.5 me bana 29/12/2026, owner OK 29/12/2026
- [x] 16. Demo: profile + inquiries poore, featured / najdiki me upar sirf jhalak (V3-11): 8.7 me bana 29/12/2026, owner OK 29/12/2026
- [x] 17. "Mere samjhaute" (V4-6): 8.5 me bana 29/12/2026, owner OK 29/12/2026
- [x] 18. Dashboard (is Part ka aakhri phase): locked design jaisa, sirf asli data, bane hue feature ke card (owner rule 22/12/2026): 8.8 me bana 29/12/2026, owner OK 29/12/2026
- [x] 19. Broker, builder aur developer bhi vendor ki dukaan se seedha poochh sakein, jaise customer (owner ka haan 29/12/2026, PDF ke baad joda): 8.9 me bana 29/12/2026, owner OK 29/12/2026

---

## Part 9: Support / Staff panel - 30 / 30
(Owner 18/12/2026: phone badalne ki request staff bhi approve kar sake; Super Admin jaisa hi niyam, 90 din me ek baar.)

Part 9 ke phase (line number neeche ki list ke; plan 29/12/2026, saare 11 ek saath jab owner master prompt bheje; rules: DECISIONS.md "Raat ka kaam: Part 9 Support / Staff panel"):
- 9.1 Staff panel ka dhaancha: har role ka apna menu aur sirf uske haq ke page, "nahi kar sakta" list server aur database par lock, har kaam ka record, Switch panel me Staff "Ready" (5 role ke test staff): line 28, 29, 30. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.2 Member ki taraf: har screen par "Madad" (FAQ + video), "Problem batao" + screenshot, error screen se "Support ko bhejo" + ticket number, "Mere tickets", support ka samay, rating: line 1, 2, 3, 4. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.3 Staff ka ticket inbox: category, priority, assign, status, jawab ka timer, ticket me apne aap details, ready replies (3 bhasha), andar ke notes, attachments: line 6, 7, 8, 9. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.4 Ticket history, search, duplicate jodna, dobara kholna; Solved par khabar + "Madad mili?"; Super Admin / developer ko aage bhejna: line 10, 11. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.5 Member search aur member ki detail (zyadatar sirf dekhna), notes, call / WhatsApp aur call ka nateeja: line 12, 13, 17. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.6 Login me madad, Pending ko Active, demo badhana aur suspend (tay had tak), View as user (sirf dekhna): line 14, 15, 16. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.7 Listing: approve / reject (ek saath bhi), member ke kehne par sudhaar, member ke liye daalna, Sold / Rented, renew, hide: line 18, 19, 20. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.8 Fake / duplicate aur photo ki jaanch, Featured ki request aage bhejna, RERA aur dukaan ka badge, document locker (permission ke saath): line 21, 22, 23. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.9 Complaint ki queue (warning, hide, suspend, aage bhejna, jawab); members ko follow-up (outreach): line 24, 25. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.10 Help ke lekh, FAQ aur video list badalna, "known problem" ka notice; reports (mera kaam, top problems, roz / hafte): line 26, 27. **Bana 29/12/2026, owner OK 30/12/2026.**
- 9.11 Dashboard ("Aaj kya karna hai", mere tickets, timer, team ka kaam), Super Admin ke dashboard me complaint / ticket ki line, poore Part ki PDF se aakhri jaanch, ek QA list: line 5. **Bana 29/12/2026, owner OK 30/12/2026.**
- Ab nahi: support ki settings ka page (Part 10 line 21), phone par notification (Part 10), Featured ka paisa aur bill (Part 11), WhatsApp / SMS ki company (Phase 2), app ke andar chat.

**User side madad (sab panels me)**
- [x] 1. Har screen par "Madad": FAQ + 30 sec video (3 bhasha), phir "Problem batao" (Common p4): 9.2 me bana 29/12/2026, owner OK 30/12/2026
- [x] 2. "Problem batao": likho + screenshot; app apne aap screen, error code, phone details bheje (Common p4): 9.2 me bana 29/12/2026, owner OK 30/12/2026
- [x] 3. Error screen se ek tap "Support ko bhejo" + ticket number (Common p4): 9.2 me bana 29/12/2026, owner OK 30/12/2026
- [x] 4. Mere tickets: status + jawab; Seedha WhatsApp / Call (support samay, samay ke baad "kal subah"); rating (Common p4): 9.2 me bana 29/12/2026, owner OK 30/12/2026

**Staff panel**
- [x] 5. Dashboard: "Aaj kya karna hai", mere tickets, SLA timer, team workload (Team Lead) (P7 Dashboard) (is Part ka aakhri phase, owner rule 22/12/2026): 9.11 me bana 29/12/2026, owner OK 30/12/2026
- [x] 6. Ek inbox: Problem batao, WhatsApp, call record, email (P7 Tickets): 9.3 me bana 29/12/2026, owner OK 30/12/2026
- [x] 7. Categories, priority, assign, status New / Open / Waiting / Solved / Closed (P7 Tickets): 9.3 me bana 29/12/2026, owner OK 30/12/2026
- [x] 8. Ticket me apne aap details (user, panel, screen, browser, app version, error, screenshot) (P7 Tickets): 9.3 me bana 29/12/2026, owner OK 30/12/2026
- [x] 9. Ready replies (3 bhasha), internal notes, attachments (P7 Tickets): 9.3 me bana 29/12/2026, owner OK 30/12/2026
- [x] 10. History, search, duplicate merge, dobara kholna (P7 Tickets): 9.4 me bana 29/12/2026, owner OK 30/12/2026
- [x] 11. Solve par notification + "Madad mili?" rating; escalate to Super Admin / developer (P7 Tickets): 9.4 me bana 29/12/2026, owner OK 30/12/2026
- [x] 12. Member search: naam, phone, email, listing, ticket number (P7 Member): 9.5 me bana 29/12/2026, owner OK 30/12/2026
- [x] 13. Member detail (zyadatar sirf dekhna): profile, plan/demo, listing, inquiries, tickets (P7 Member): 9.5 me bana 29/12/2026, owner OK 30/12/2026
- [x] 14. Login madad: session reset, force logout, Google link dikkat (P7 Member): 9.6 me bana 29/12/2026, owner OK 30/12/2026
- [x] 15. Pending ko Active; demo badhana (tay limit tak); temporary suspend (P7 Member): 9.6 me bana 29/12/2026, owner OK 30/12/2026
- [x] 16. View as user (sirf dekhna, audit log, permission) (P7 Member): 9.6 me bana 29/12/2026, owner OK 30/12/2026
- [x] 17. Member notes; call / WhatsApp + call ka result (P7 Member): 9.5 me bana 29/12/2026, owner OK 30/12/2026
- [x] 18. Listing approval queue + reject kaaran list; bulk approve / hide (P7 Listing): 9.7 me bana 29/12/2026, owner OK 30/12/2026
- [x] 19. Member ke kehne par listing sudhaar (audit log); member ke liye listing daalna + owner banana (P7 Listing, V4-2): 9.7 me bana 29/12/2026, owner OK 30/12/2026
- [x] 20. Sold / Rented mark, renew / expire, hide / unhide; complaint par turant hide (P7 Listing): 9.7 me bana 29/12/2026, owner OK 30/12/2026
- [x] 21. Fake / duplicate jaanch + merge; photo / video quality check (P7 Listing): 9.8 me bana 29/12/2026, owner OK 30/12/2026
- [x] 22. Featured request Finance / Super Admin tak (P7 Listing): 9.8 me bana 29/12/2026, owner OK 30/12/2026
- [x] 23. Verification: email / phone status, OTP dobara bhejna; RERA aur vendor badge; document locker (permission ke saath) (P7 Verification): 9.8 me bana 29/12/2026, owner OK 30/12/2026
- [x] 24. Complaint queue: warning, hide, temp suspend, escalate; record + complaint karne wale ko jawab (P7 Complaint): 9.9 me bana 29/12/2026, owner OK 30/12/2026
- [x] 25. Outreach: follow-up list, ready templates (3 bhasha), call result, onboarding madad (P7 Outreach): 9.9 me bana 29/12/2026, owner OK 30/12/2026
- [x] 26. Help content: FAQ / articles / video list edit; known problem notice (P7 Help): 9.10 me bana 29/12/2026, owner OK 30/12/2026
- [x] 27. Reports: mera kaam, top problems, daily / weekly (P7 Quality): 9.10 me bana 29/12/2026, owner OK 30/12/2026
- [x] 28. Staff roles menu: Support Agent, Team Lead, Verification Officer, Finance Manager, Analyst (P7 Staff roles): 9.1 me bana 29/12/2026, owner OK 30/12/2026
- [x] 29. Staff "nahi kar sakta" list server par lock; Broker private data kabhi nahi; samjhauta record sirf dispute me permission se (P7, V3-10, V4-6): 9.1 me bana, samjhauta ka record 9.11 me, 29/12/2026, owner OK 30/12/2026
- [x] 30. Staff ka har kaam audit log; 2FA; admin 30 min khaali to logout (P7, V5-24): 9.1 se 9.11 ke har kaam isi record me, 29/12/2026, owner OK 30/12/2026
- (Baad ke phase me, abhi nahi: in-app chat (Common p4))

---

## Part 10: Super Admin (rest) + notifications - 34 / 36

Part 10 ke phase (line number neeche ki list ke; plan 30/12/2026, 14 phase; ek phase poora aur har jagah hara, tabhi agla; shuru sirf owner ki haan ke baad; rules: DECISIONS.md "Part 10 Super Admin (rest): plan and rules"):
- 10.1 (bana, owner OK 31/12/2026) Phone par notification: app band ho tab bhi, member ki bhasha me, tap par sahi page; Notification Center aur "kaunsi khabar chahiye": line 26, 28
- 10.2 (bana, owner OK 31/12/2026) Saari khabrein jodna, har role ki apni (listing, 15 din check, lead, yaad, samjhauta, demo 2 din + 1 din, ticket, complaint, naya member); har type ON / OFF: line 27, 29
- 10.3 (bana, owner OK 31/12/2026) Login ki settings: Phone OTP, captcha, email aur translation ki company, Remember me ke din: line 25, 25a, 25b, 25c, 25d
- 10.4 (bana, owner OK 31/12/2026) Nigrani: shak wali baat par turant alert, limit ki settings, blocked IP, API kitni chali: line 22, 23, 30
- 10.5 (bana, owner OK 31/12/2026) Master Control 1: koi bhi feature ya poora panel ON / OFF; sab / role / plan / ek member; chhupa, "Jald aa raha" ya lock: line 12, 13
- 10.6 (bana, owner OK 31/12/2026) Master Control 2: tay samay par, history aur wapas, settings ki file, emergency switch, khatarnak kaam par kaaran + 2FA: line 14, 15, 17
- 10.7 (bana, owner OK 31/12/2026) Member par poora control: uski nazar se dekhna, member / listing badalna, delete ki request, 30 din me wapas laana; naya member khud jodna (owner haan 30/12/2026): line 16, 16a, 24
- 10.8 (bana, owner OK 31/12/2026) Broker ka private data dekhne ka switch (shuru se OFF); samjhaute ki settings: line 18, 19
- 10.9 (bana, owner OK 31/12/2026) Aangan ki apni property: Saved, website / network / ek broker, wapas: line 20
- 10.10 (bana, owner OK 31/12/2026) Fake / duplicate aur complaint ka baaki hissa, galat shabd ki list, review ki jaanch + customer ke apne shabd, support ki settings: line 1, 2, 3, 21
- 10.11 (bana, owner OK 31/12/2026) Website ka content, app ke shabd 3 bhasha me, notification / email / WhatsApp ke message: line 7, 8, 9
- 10.12 (bana, owner OK 31/12/2026) Branding: naam, tagline, logo, icon, rang, footer, contact, SEO; pehle dekho, publish, wapas: line 11
- 10.13 (bana, owner OK 31/12/2026) Event / expo / seminar (website par list bhi, Part 4 line 17), Featured aur ads ka page: line 4, 5, 6
- 10.14 (bana, owner OK 31/12/2026) Excel / PDF me nikaalna, dashboard ke baaki card, poore Part ki PDF se aakhri jaanch, ek QA list: line 10, 34
- Ab nahi: Featured / banner / event ka paisa, plan, income ke card (Part 11); SMS / WhatsApp ki company (Phase 2).

**Listing, complaint, content**
- [x] 1. Fake / duplicate listing pehchaan (phone + photo se) (P1 Listing) (the engine is there since 9.8: `admin/checks`, page `/app/listings/check`; Super Admin only needs his line in the menu and on the dashboard) (10.10: bana: "Check properties" (double aur kharab photo, 9.8 se) Super Admin ke menu me; tests pass, owner OK 31/12/2026)
- [x] 2. Complaint aur report management (P1 Listing) (10.10: bana: shikayat 9.9 se; 10.10: shikayat ke page par review ke shabd, hataya hua star kahin nahi ginta, staff ki seema Super Admin tay karta hai; tests pass, owner OK 31/12/2026)
- [x] 3. Spam / banned words list, reviews moderation, support tickets inbox (P1 Listing); iske saath customer review me apne shabd bhi likh sake (owner ka haan 29/12/2026) (10.10: bana: mana shabd ki list (har form par rok), review pehle Super Admin padhta hai; support tickets Part 9 se; tests pass, owner OK 31/12/2026)
- [x] 4. Featured / premium listing aur advertisement management (P1 Plan) (10.13: bana: menu "Featured": property ya project ko Home par sabse upar, din ke saath; support ki bheji maang par Haan / Na; Home ke upar ka ad "Banner" se; paisa Part 11; tests pass, owner OK 31/12/2026)
- [x] 5. Banner management: local advertiser banner, seminar events (P1 Plan) (banner 7.11 me bana 28/12/2026, owner OK 28/12/2026; events yahin) (10.13: bana: seminar "Events" me; banner 7.11 se; tests pass, owner OK 31/12/2026)
- [x] 6. Event / expo management (Akshay Tritiya, Dhanteras, Diwali) (P1 Plan) (10.13: bana: menu "Events": offer (Akshay Tritiya, Dhanteras, Diwali), expo, seminar; website par list aur apna page; tests pass, owner OK 31/12/2026)
- [x] 7. Home page aur website content control (P1 Content) (10.11: bana: Settings > "Website": har page ke shabd, aur Home par kitni nayi property; tests pass, owner OK 31/12/2026)
- [x] 8. Translations edit (en / hi / gu) (P1 Content) (10.11: bana: Settings > "Words of the app": har shabd khoj kar teen bhasha me badlo; tests pass, owner OK 31/12/2026)
- [x] 9. Notification, email, WhatsApp templates (language-wise) (P1 Content) (10.11: bana: Settings > "Messages": notification, email, WhatsApp ke shabd teen bhasha me; tests pass, owner OK 31/12/2026)
- [x] 10. Data export (Excel / PDF) (P1 Content) (10.14: bana: Aangan control > "Download data": 8 list, tareekh chuno, Excel ya PDF, kaaran + code, record; tests pass, owner OK 31/12/2026)
- [x] 11. Branding: naam, tagline, logo light/dark, favicon, app icon, colors, footer, support contact, social, SEO; preview, publish, rollback (P1 Branding) (10.12: bana: Settings > "Branding": pehle preview, phir Publish, purana version wapas; tests pass, owner OK 31/12/2026)

**Master Control**
- [x] 12. Feature Control Center: Platform > Panel > Feature ON / OFF; poora panel band (P1 Master Control) (10.5: bana (Aangan control > Features on and off): har panel ki har suvidha, poora panel, website ke 4 page; server par bhi band; tests pass, owner OK 31/12/2026)
- [x] 13. Kiske liye: sab / role / plan / member (priority member > plan > role > sab); OFF par chhupa / "Jald aa raha" / lock + Upgrade (P1 Master Control) (10.5: bana: sab / role / demo ya active / ek member; chhupa, Jald aa raha, lock; asli plan Part 11 me judenge; tests pass, owner OK 31/12/2026)
- [x] 14. Schedule, history + rollback, settings export / import (P1 Master Control) (10.6: bana: suvidha sirf kuch din ke liye (pehla / aakhiri din); "Who changed what" me har setting par "Put it back"; settings ki file rakhna aur lagana; tests pass, owner OK 31/12/2026)
- [x] 15. Emergency: maintenance, read-only, signup band, listing band, Google login band; Phone OTP ON/OFF (P1 Master Control) (10.6: bana (Aangan control > Emergency switches): Aangan band, sirf dekhna, naye khaate band, nayi property band, Google login band; tests pass, owner OK 31/12/2026)
- [x] 16. View as user (banner); kisi bhi member / listing edit, approve, hide; soft delete + 30 din restore, duplicate me band hua account bhi (owner haan 23/12/2026) (P1 Master Control) (10.7: bana: "View as user" 15 minute sirf dekhna; band khaata aur delete ki property 30 din me wapas, uske baad sirf Super Admin hamesha ke liye hataye; tests pass, owner OK 31/12/2026)
- [x] 16a. Super Admin khud naya member jode: role, naam, phone, email, shehar (owner 23/12/2026; PDF me nahi tha, owner ne jodha). Tareeka samjhaya, owner haan 30/12/2026 (DECISIONS.md) (10.7: bana: Members > "+ Add member"; registration wali hi jaanch, demo ya active, member ko email, Terms khud tick kare; tests pass, owner OK 31/12/2026)
- [x] 17. Khatarnak kaam par confirm + wajah + dobara 2FA (P1 Master Control, V5-24) (10.6: bana: Super Admin ka har badlav kaaran + authenticator code + record; ek test naye raste ko bhi pakadta hai; owner OK 31/12/2026)
- [x] 18. "Broker Private Data dekhna" switch (shuru se OFF; broker chunna; kaaran + 2FA + audit) (V3-10) (10.8: bana: "Broker private data" shuru se OFF; chune hue broker, har baar kaaran + code, sirf 15 minute dekhna, har dekhna record me, staff kabhi nahi (server aur database); tests pass, owner OK 31/12/2026)
- [x] 19. Samjhauta record page (search, filter, timeline, PDF), settings (jawab ki avadhi, Aangan line 3 bhasha), har type ON/OFF (V4-6) (3.10a: record page, search, timeline, print / PDF bana, owner OK 25/12/2026; settings, ON/OFF BAAKI) (10.8: bana: "Rules for agreements": jawab ke din, Aangan ki line 3 bhasha me, samjhaute ke tareeke ON / OFF; record pehle se (Agreements); tests pass, owner OK 31/12/2026)
- [x] 20. Aangan ki apni property: Saved (draft), publish / network / ek broker, bulk, unpublish (V4-9) (10.9: bana: "Aangan's property": Saved > website / Broker Network / ek broker, ek saath kai, wapas lena; poochhtaachh aur samjhaute ka jawab wahin; tests pass, owner OK 31/12/2026)
- [x] 21. Support settings: categories, priority, SLA, samay, numbers, ready replies, staff limits, escalation (P1 Support settings) (ready replies, help ke sawaal, notice aur support ki report 9.10 se `/app/settings/help` aur `/app/reports` par hain; Super Admin ko sirf menu ki line chahiye) (10.10: bana: Settings > Support (samay, jawab ka waqt, vishay, number, staff ki seema, der wala ticket apne aap upar) aur menu me "Reports"; tests pass, owner OK 31/12/2026)
- [x] 22. Rate limit settings + blocked IP (P1 Security) (10.4: bana (Watch and limits > Limits, Blocked); listing aur enquiry ki roz ki seema Listings ki settings me; tests pass, owner OK 31/12/2026)
- [x] 23. API Usage Monitor (P1 Security) (10.4: bana (Watch and limits > Use): kaun, kab, kaunsi API, kitni baar; tests pass, owner OK 31/12/2026)
- [x] 24. Account delete requests ki list aur action (V3-2) (10.7: bana: Aangan control > "Closed and deleted"; data ki copy member khud download kare; tests pass, owner OK 31/12/2026)
- [ ] 25. Settings > Login aur OTP: Phone OTP ON/OFF, provider, keys (encrypted), DLT ID, "Test OTP bhejo" (V5-20) (10.3: bana jitna abhi ho sakta hai: Phone / Dono ka chunav band hai aur kaaran likha hai (SMS company nahi); DLT aur Test OTP company judne par; tests pass, owner OK 31/12/2026) (BAAKI: SMS ki company, DLT, Test OTP: Phase 2, owner kahe tab)
- [x] 25a. Master Control > Security > "Captcha provider" (Turnstile / Google reCAPTCHA / Off) screen, 2FA confirm + change log, sirf locked components (V5-25) (1.4: backend switch + change log + database niyam bane; screen Super Admin login + 2FA (1.10) ke baad) (10.3: screen bani, doosri company chunne se pehle box ek baar hal karna zaroori; tests pass, owner OK 31/12/2026)
- [x] 25b. Settings > Login aur OTP > "Email provider" (Brevo / apna domain SMTP) switch, 2FA confirm + change log, keys sirf Environment Variables me (owner rule 15/12/2026) (1.4: backend switch + change log bane; screen 1.10 ke baad) (10.3: screen bani, "mujhe test email bhejo"; tests pass, owner OK 31/12/2026)
- [x] 25c. Master Control > Security > "Login session" (Remember me ke din: 7 / 15 / 30 ya koi bhi), 2FA confirm + change log (owner rule 15/12/2026, V5 point 26) (1.5: backend setting + change log bane; screen 1.10 ke baad) (10.3: screen bani, 7 / 15 / 30 ya khud ka number; tests pass, owner OK 31/12/2026)
- [x] 25d. Translation ki company ka switch (Google / doosri company / Off), 2FA confirm + change log, keys sirf Environment Variables me (owner haan 23/12/2026) (10.3: bana: Google Gemini / Microsoft / Off; tests pass (Microsoft asli key se nahi jaancha, key nahi hai), owner OK 31/12/2026)

**Notifications**
- [x] 26. Web Push (installed PWA, app band ho tab bhi), user ki language, deep link (V4-11) (10.1: bana: Web Push app band ho tab bhi, member ki bhasha, tap par sahi page; tests pass, owner OK 31/12/2026)
- [x] 27. Sab events wire: listing, expiry, 15 din check, lead, reminders, agreement, demo 2 din + 1 din, plan expiry, ticket, complaint (role-wise list) (V4-11) (10.2: bana: har role ko sirf uske kaam ki khabar, 62 prakaar; tests pass, owner OK 31/12/2026. Plan / payment ki khabar Part 11 ke saath)
- [x] 28. Notification Center (history) + user preferences (account / agreement band nahi) (Common p3, V4-11) (10.1: bana: Notification Center + pasand, account aur agreement band nahi hote; tests pass, owner OK 31/12/2026)
- [x] 29. Master Control se har notification type ON / OFF; background queue (V4-11) (10.2: bana: Aangan control > Notifications, har prakaar ON / OFF, kaaran + code, record, wapas default; tests pass, owner OK 31/12/2026)
- [x] 30. Alerts: ek IP se zyada login try, achanak zyada download -> Super Admin ko turant (V5-24 "Nigrani") (10.4: bana (Watch and limits > Alerts + phone par khabar); tests pass, owner OK 31/12/2026)
- [ ] 34. Super Admin dashboard ke baaki card: leads, income, plans, complaints, tickets (is Part ka aakhri phase; owner rule 22/12/2026) (10.14: bana: "Enquiries" (7 / 30 din) aur "On the website now" (banner, event, Featured); complaint / ticket 9.11 se; income aur plan Part 11 me; tests pass, owner OK 31/12/2026) (BAAKI: income aur plan ke card, Part 11)

---

## Part 11: Payment system - 0 / 14

Part 11 ke phase (line number neeche ki list ke; plan 31/12/2026, 10 phase; ek phase poora aur har jagah hara, tabhi agla; rules: DECISIONS.md "Part 11 Payment: plan and rules"):
- 11.1 Plan ki table: har role ke apne 3 plan (naam, daam, din, ON / OFF) aur unki ginti (property, project, team, lead, photo, video), Super Admin khud badle; server par limit lagu: line 1 (bana, owner ka test baaki, 31/12/2026)
- 11.2 Kis plan me kaunsi suvidha: har role ki suvidhayein tick karna, "Features on and off" se jodna, member ko taala + "kis plan me milega": line 1 (bana, owner ka test baaki, 31/12/2026)
- 11.3 Ek Payment Service + 3 adapter, Settings > Payment (locked screen), keys encrypted, 2FA, record: line 2, 3, 4 (bana, owner ka test baaki, 31/12/2026; "Rs 1 test" 11.6 me)
- 11.4 Member: plan chuno, bill, UPI QR, "UPI app se pay karo", UTR + screenshot, 24 ghante chalu; har payment ek format me: line 5, 6, 7 (bana, owner ka test baaki, 31/12/2026)
- 11.5 "UPI verification": Payment mila / Nahi mila, ek UTR ek baar, 24 ghante, 2 reject ka niyam, roz yaad: line 8, 9 (bana, owner ka test baaki, 31/12/2026; Finance Manager ke button 11.7 me bane)
- 11.6 Razorpay aur Cashfree: signature, ek hi baar, purana message rok, Test / Live alag; key aane tak band: line 10 (bana, owner ka test baaki, 31/12/2026)
- 11.7 Bill (invoice) aur payment ki list, Finance Manager ka menu, member ke apne bill: line 11 (bana, owner ka test baaki, 31/12/2026)
- 11.8 Demo khatam, plan khatam hone ki yaad, renew aur upgrade, sab panel me; listing chhupna aur wapas aana: line 12, 14 (bana, owner ka test baaki, 01/01/2027)
- 11.9 Paid jagah: Featured (property, project, dukaan, broker ki 2 jagah), banner, event: daam Super Admin ka: line 13 (saath me Part 3 line 27, Part 6 line 19, Part 8 line 11) (bana, owner ka test baaki, 01/01/2027)
- 11.10 Points ka inaam, demo se paid ki ginti, income aur plan ke card, download me payment, poore Part ki PDF se aakhri jaanch, ek QA list (saath me Part 2 line 1, 14, Part 3 line 13, 36, 37, Part 5 line 33, Part 6 line 4, Part 7 line 15, Part 8 line 12, Part 10 line 34)

- [ ] 1. Subscription plans + limits (Builder / Broker / Developer alag; listing, user, lead) (P1 Plan) (11.1 aur 11.2: bana, tests pass, owner ka test baaki) (owner haan 25/12/2026: har role ke 3 plan Free / Normal / Premium, Super Admin khud bhare; Free sirf Customer)
- [ ] 2. Ek Payment Service + adapters UPI (QR), Razorpay, Cashfree (teeno pehle din se) (V5-17) (11.3: settings aur keys ki jaanch bana; payment khud 11.4 aur 11.6: bana, tests pass, owner ka test baaki)
- [ ] 3. Super Admin > Settings > Payment (locked screen): tareeka, provider, keys, Test / Live, "Rs 1 test", Save (V5-17, design-reference) (11.3: bana, tests pass, owner ka test baaki; Rs 1 test 11.6 me bana)
- [ ] 4. Keys encrypted, **** dikhen; sirf Super Admin + 2FA; har badlav record (V5-17) (11.3: bana, tests pass, owner ka test baaki)
- [ ] 5. Har payment ek format me: member, plan, amount, invoice no, provider, transaction ID, status (V5-17) (11.4: bana, tests pass, owner ka test baaki)
- [ ] 6. UPI QR: amount + invoice pehle se bhara; "UPI app se pay karo" (GPay / PhonePe / Paytm) (V5-18) (11.4: bana, tests pass, owner ka test baaki)
- [ ] 7. UTR (12 ank) + optional screenshot -> "Verification pending" -> 24 ghante provisional plan (V5-18) (11.4: bana, tests pass, owner ka test baaki)
- [ ] 8. Super Admin / Finance: "Payment mila" (plan pakka + invoice) / "Nahi mila" (kaaran + notification); 24 ghante me verify nahi to band (V5-18) (11.5: bana, tests pass, owner ka test baaki; Finance Manager 11.7 me bana)
- [ ] 9. Ek UTR ek baar; 2 se zyada provisional reject par provisional band; pending ka roz reminder (V5-18) (11.5: bana, tests pass, owner ka test baaki)
- [ ] 10. Gateway: signature check, idempotency, replay rok (V5-24 "Payment") (11.6: bana, tests pass, owner ka test baaki; asli payment uske keys aane par)
- [ ] 11. Invoices + payments list (Super Admin, Finance Manager menu) (P1 Plan, P7 Staff roles) (11.7: bana, tests pass, owner ka test baaki)
- [ ] 12. Demo khatam: login -> plan + payment screen + Help; data safe; listing payment tak hidden, phir wapas (V5-22) (11.8: bana, tests pass, owner ka test baaki)
- [ ] 13. Payment sirf Aangan ki services (subscription, featured, promotion, banner, event) (V5-17, V4-1) (11.9: bana, tests pass, owner ka test baaki)
- [ ] 14. Plan expiry / upgrade flow sab panels me (P1 Plan, P5 Extra) (11.8: bana, tests pass, owner ka test baaki)

---

## Part 12: Launch prep (security, speed, live server) - 0 / 17

- [ ] 1. Hostinger KVM 2 (Mumbai) par Docker: app + API + Postgres + Redis, Docker non-root, bina code badle (V4-10, V3-12) (12.1a: test site Hostinger par, owner ka faisla 28/12/2026, BANA, owner OK 28/12/2026; asli launch, Redis aur backup apne server par baad me)
- [ ] 2. Cloudflare aage: firewall, DDoS, CDN, Brotli / HTTP2 (V4-10, V5-24)
- [ ] 3. Server: sirf zaroori port, SSH key-only, root login band, auto security update, galat login IP band (V5-24 "Server")
- [ ] 4. Roz encrypted backup, alag jagah, 30 din; restore test har mahine (V5-24 "Backup")
- [ ] 5. Redis cache, DB indexes, read replica jab zaroorat (V4-10); rate limit ki ginti Redis me (`REDIS_URL`), taaki kai server par bhi sahi gine (owner rule 16/12/2026)
- [ ] 6. Load test (10,000 users), speed check 1-2 sec / 0.5 sec (V4-10, V5-19)
- [ ] 7. OWASP ZAP scan testing link par; penetration-test checklist (V5-24 "Code"). Yahin: API ki list wala page (`/api/v1/docs`) launch par band (`API_DOCS=false` launch wale server ki script me; test server par `true` hai, 28/12/2026)
- [ ] 8. Test / live keys alag; har 90 din keys badalna (V5-24 "Teen duniya")
- [ ] 9. Super Admin panel alag address, chahein to IP allowlist (V5-24 "Login")
- [ ] 10. Owner accounts par 2FA (GitHub, Google, Hostinger, Cloudflare, Brevo, domain, email) - step by step guide (V5-24 "Owner")
- [ ] 11. Domain lock; SPF / DKIM / DMARC (V5-24 "Owner"); live par email apne domain se (no-reply@...), owner ko DNS steps dena (owner rule 15/12/2026)
- [ ] 12. Hack hone par plan (emergency switch, rollback, users ko suchna); data leak par 72 ghante me suchna (V5-24 "Process", "Data")
- [ ] 13. "Security problem batao" page (V5-24 "Process")
- [ ] 14. Staff ke jaate hi access band (process + button) (V5-24 "Process")
- [ ] 15. DPDP: data download aur delete ki samay-seema; Terms / Privacy lawyer se final (V5-24, V3-2)
- [ ] 16. Final knip + saare tests + live deploy + rollback test (V4-10, V5-19); live server par `APP_ENV=production` (isse /design page band hota hai)
- [ ] 17. "Apna SMTP" email provider (Gmail App Password / apne domain ka mail) + Super Admin switch Brevo / Apna SMTP, "Test email bhejo" button ke saath (owner rule 16/12/2026; Render free par SMTP ports band, isliye Hostinger par)
- (Suggestion, baad me: saal me ek baar bahar ki company se pen-test (V5-24))

---

## Part 1 (Base) ka plan: chhote phases

Har phase ke end me: tests, commit, free test link par phone check, Testing PDF, yahan update.
Jahan key / ID chahiye, wahan owner ko exact steps diye jaayenge (key sirf hosting ke Environment Variables me).

| Phase | Kya banega | Checklist lines | Owner se kya chahiye |
|-------|------------|-----------------|----------------------|
| 1.1 | Project ka dhaancha: frontend + backend + database setup, Docker, `/api/v1` + API docs, health check, CI (tests, lint, knip), Dependabot, CodeQL, secret scanning | 1, 2, 3, 6, 7 | Kuch nahi (GitHub settings ke steps baad me) |
| 1.2 | Real database (Supabase) + pehli tables (user, role, session, device, consent, audit log) + row-level security; free test link (Vercel + Render) staging + live alag | 4, 5, 22 (base) | Supabase, Vercel, Render free account (steps dunga) |
| 1.3 | Design tokens (locked file se) + basic components + 3 bhasha + Light / Dark / Auto + font size; ek component dekhne wala page; 390 / 360 / 1280 screenshot compare | 8, 9, 10, 11, 12 | Kuch nahi |
| 1.4 | Messaging / OTP Service + SMTP email adapter (staging Brevo, live apna domain) + Email provider switch, OTP niyam, Captcha Service (Turnstile ON, reCAPTCHA backup OFF) | 13, 14, 21 | Brevo SMTP key + Cloudflare Turnstile keys Render me (steps diye) |
| 1.5 | Login screen (locked) + Email OTP login + Remember me session (point 26) + logout | 15, 15a | Kuch nahi |
| 1.5a | Owner rule: input focus style (gol border brand rang me, andar chaukor nahi; har input) | 9 | Kuch nahi |
| 1.5b | Owner rules: login ek card, security check hamesha dikhe + "Check again", Remember me sirf box se, autofill rang; Login method (point 27) | 15, 15b | Kuch nahi |
| 1.5c | Owner staging test ke fail theek + "Done ki checklist" (CLAUDE.md section 18): API pehle Live phir web, staging par browser test, koi 404 nahi, favicon | 15 | Kuch nahi |
| 1.6 | Google login (real) + captcha tick bhasha / theme par bana rahe | 15 | Google Cloud OAuth Client ID / Secret Render me (ho gaya 16/12/2026) |
| 1.7 | Registration 2 step (locked) + sahmati record + phone +91 unique + Gmail normalise + temp email band + device pehchaan; ek account ek role | 16, 17, 18, 19, 20 | Kuch nahi |
| 1.8 | Dashboard shell har role ka (locked) + account state screens (demo banner, pending, block, demo khatam ka raasta) | 25, 26 | Kuch nahi |
| 1.9 | Settings (locked): profile, bhasha, theme, devices list + sab jagah logout, data download request, account delete; Terms + Privacy pages | 27, 28 | Kuch nahi |
| 1.10 | Device lock + "Aap nahi the?" link + 2FA (authenticator) Super Admin / staff ke liye; pehla Super Admin account (owner ka) | 23, 24 | Owner ka Super Admin email (ek business sawal, us waqt) |
| 1.11e | Email badalna (owner OK 18/12/2026; PDF me hai): purane + naye email par code | 27 (part) | Kuch nahi |
| 1.11 | PWA: install, app-shell, silent auto-update, min-version check, error / 404 / offline page | 29, 30 (part) | Kuch nahi |
| 1.12 | Security pass (CSP, request ID, Sentry, audit log base, logs me personal data nahi, idempotency, retry, CI speed budget) + Live sync base + poore Base ka test + Testing PDF | 30, 31, 32, 34 | Sentry free account (steps OWNER-STATUS me) |
