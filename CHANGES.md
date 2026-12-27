# CHANGES (log of what changed, newest first)

Format: date (DD/MM/YYYY) | phase | what changed | commit
Entries with phase "Owner rule" are owner decisions and win over the PDF (CLAUDE.md section 16).

27/12/2026 | 7.6 Kagaz ki tijori (7/12, NA order, TP naksha) | the papers of a project (7/12, NA order, TP map) in a locker: encrypted, no public file, a link that ends after 5 minutes, each look written down; opens only for somebody the developer said yes to AND Super Admin verified, for 7 days, both can close it at once; the website only says "7/12 is there"; test papers and requests in every state | PR #254, Live as af2b3a9, staging check 344/344 | see git log
27/12/2026 | 7.5 Project kitna aage badha, aur project ke paise ka hisaab | how far the work of a project is, in percent and by kind of work (roads, drains, water, structure ...), said by the developer, shown to everybody on the website; money of a project (planned, paid, came in, sold and booked) only for its developer and Super Admin, encrypted, checked by the server and by the database; test data | PR #253, Live as ebbf6de, staging check 342/342 | see git log
27/12/2026 | 7.4 Plot ka naksha, aur website par township / plotting | each plot of a developer with number, size and status (free / booked / sold) on a map of rows, whole rows added at once, one tap books or sells; the website shows the map on the page of a project (never who bought) and has a list of all township / plotting projects; test plots | PR #251, Live as c367cfe, staging check 340 of 340 passed (two that ran out of time on a busy machine passed when run again alone) | see git log
27/12/2026 | 7.3 Project ki kism, master plan, har project ka RERA number aur map | a developer adds a project as Township / Plotting / Residential / Commercial with a master plan, Super Admin approves; every project of builder and developer can have its own RERA number and a pin on the map, also added later without a new check; test projects | PR #249, Live as 3679f9f, staging check 330 | see git log
27/12/2026 | 7.2 Land bank: jameen ka record | land bank of a developer: name, place, survey number, size, address, pin, note, and for NA / TP / development permission / RERA the state, number and day; list with search, one page per land, delete with Undo; encrypted, only for him and Super Admin; test lands | PR #247, Live as 718a535, staging check 328 | see git log
27/12/2026 | 7.1 Developer ki company aur Verified badge | company of a developer: name, logo, banner, since when, about, office, RERA number with the Verified badge; public page and Directory (says Developer); Home of the developer panel; Switch panel: 3 test developers | PR #245, Live as 9de403c, staging check 326 / 326 | see git log
27/12/2026 | Plan: Part 7 Developer panel | 9 phases (7.1 to 7.9), to be built in one go like the Builder panel when he sends the master prompt (he asked for it); with the own RERA number and map pin of every project in 7.3; rules in DECISIONS.md "Raat ka kaam: Part 7 Developer panel" | see git log
27/12/2026 | Owner OK: Part 6 (6.1 to 6.9) | He tested the whole Builder panel and said OK. 21 of 23 lines of Part 6 done (buying a plan and paid promotion are Part 11), and the project page of Part 4; overall 56.9% | see git log
27/12/2026 | Owner rule | Builder panel: yes to all 24 questions as advised; every project gets its own RERA number (and the pin on the map) later, not now; paid promotion = the "Featured" place, price in Part 11 | DECISIONS.md "Baad me poochna hai (Builder panel)" | see git log
27/12/2026 | 6.9 Builder ka dashboard, sales report aur plan | dashboard of a company (what waits, units, what was sold, newest customers, next visits), sales report of a financial year, plan and bills; final check of Part 6 and one QA list | PR #240, Live as 63f944c, staging check 324 / 324 | see git log
27/12/2026 | 6.8 Vendor ko kaam dena, aur project ka link sabko | the work on a project given to a vendor by an agreement (the work, one price, days), vendor Home with his agreements, the open page of a project sent on WhatsApp | PR #238, Live as 2a50514, staging check 322 / 322 | see git log
27/12/2026 | 6.7 Sab brokers ko project, aur commission ka hisaab | a project for all brokers on one set of terms, the customers whom a broker brings (hidden until given), units sold and the record of commission | PR #236, Live as 5188b74, staging check 318 / 318 | see git log
27/12/2026 | 6.6 Project broker ko dena (samjhauta) | a project or some of its units given to one broker by an agreement: commission on each unit, nothing open before the yes, over at once at the end | PR #234, Live as bf3ef88 (server; website with the next deploy, because Vercel had reached its number of builds for the day), staging check follows with that deploy, result in the entry of Phase 6.7 | see git log
27/12/2026 | 6.5 Project ke grahak aur site visit | customers of the projects: who asked, given to a person of the team (Sales sees only the own ones), site visits in a calendar, a unit booked for a customer | PR #232, Live as 0dfcfad, staging check 306 / 306 | see git log
27/12/2026 | 6.4 Company ki team | team of a company: Owner, Manager and Sales with own login by email invitation; what each may do is checked in the server and in the database; removed = out at once, the work stays | PR #229, Live as 3492496, staging check 300 / 300 | see git log
27/12/2026 | 6.3 Unit, daam aur website par project | units of a project (floors x units at once), free / booked / sold once only, price and payment plan as information, page of a project on the website, projects on the company page | PR #228, Live as b0a5220, staging check 296 / 296 | see git log
27/12/2026 | 6.2 Builder ka project | project wizard in five steps, photos, video, brochure PDF, floor plans, 3D design, approval by Super Admin, seven test projects; Vercel: no preview builds of work branches (PR #226), the free limit of builds a day was used up | PR #225, Live as c7c50ff (web ddba8cf), staging check 294 / 294 | see git log
27/12/2026 | 6.1 Builder ki company aur Verified badge | company profile, RERA + Verified badge, public page /builders/:id, Directory > Builders, Switch panel: 3 test builders | PR #223, Live as f7f8bd3, staging check 282 / 282 | see git log
26/12/2026 | Owner OK: Part 5 (5.1 to 5.9) | He tested the whole Broker panel and said OK, and yes to all 28 questions as advised. 33 of 34 lines of Part 5 done (the last one, buying a plan, is Part 11); overall 47.2% | see git log
26/12/2026 | Plan: Part 6 Builder panel | 9 phases (6.1 to 6.9), to be built in one go like the Broker panel when he sends the master prompt; rules in DECISIONS.md "Raat ka kaam: Part 6 Builder panel" | see git log
26/12/2026 | 5.9 Dashboard, reports, plan | Home of a broker as in the locked design with real numbers (commission that came by today / week / month / year, four quick buttons, four numbers, recent enquiries, top property), a report of the financial year month by month, "Plan and bills" with the free days and what is open; older test deals and test enquiries for Test Broker 1. The Broker panel (Part 5) is built, 34 of 34 lines wait for the owner's test | PR #220, Live as f96f127, staging check 278 / 278 pass | see git log
26/12/2026 | 5.8 Customer's right and referral | What a customer looks for goes to another broker by agreement (commission first; the name and number of the customer never go along), "Customers registered" on a property: whoever registers a customer first keeps that customer for it and others only see who and when, a broker invites brokers with a link; Super Admin sees both records; test customers, agreements and registrations for the test brokers | PR #218, Live as d388979, staging check 274 / 274 pass (3 ne doosri koshish me) | see git log
26/12/2026 | 5.7 Broker Network | Property of all brokers with terms fixed when it is put in (open for all, on request, first 5), "I am interested" makes the agreement, two doors on a property's page (website / network, each on and off), one tap out of the private diary, a demo sees only the number and 12 properties without broker or terms; Test Broker 4 (demo) and 4 network test properties | PR #216, Live as 35a4f87, staging check 270 / 270 pass (1 after a rerun) | see git log
26/12/2026 | 5.6 Broker to broker | A broker gives a property to other brokers by agreement (part of the commission, several at a time), by name or broker ID; nothing shared before both say yes, then the property without address, papers or owner, closed at once when it ends; "Given to me", WhatsApp link that opens after the login, "Deal done" and "Commission settled" as a record only; test agreements in every state | PR #214, Live as 2f1de60, staging check 260/260 | see git log
26/12/2026 | 5.5 Broker: private diary | Notes and reminders, contacts (also from a phone or Excel file), private property with photos, private files, own data as Excel; only that broker sees it: checked in the server and by row-level security, names, numbers, addresses, texts and files encrypted; every delete has Undo; reminders of today on Home | PR #212, Live as 8a41f67, staging check 255 of 256 passed, the last one (Google key check right after the start) passed on a second run | see git log
26/12/2026 | 5.4 Broker: deals and commission | Deals for buying, selling and rent in five stages, done / not happened; commission as percent, months of rent or amount, money received written down by hand, still to come, this month, this financial year; calculator; only that broker sees it (encrypted, row-level security) | PR #210, Live as 841f396, staging check 236 / 236 pass | see git log
26/12/2026 | 5.3 Broker: customers | "My customers": add by hand or keep one who asked on Aangan; what he looks for, status, notes, visits, follow-up reminder (Home, menu number, list), Call and WhatsApp with a ready reply, delete with Undo; only that broker sees it (encrypted, row-level security) | PR #208, Live as 4d6d2cd, staging check 222/222 (one of them on the second run: Google's key check had lost one request when the server started) | see git log
26/12/2026 | 5.2 Broker: property | "My property" for brokers, "Whose property is it?" (an owner's / my own), owner's name and number only for that broker (V3-9), pincode as its own question, 8 test properties of brokers in every state | PR #206, Live as 79f2399, staging check 212/212 | see git log
26/12/2026 | 5.1 Broker: profile and Directory | "My profile" (photo, office, years, areas, address), public page and Directory > Brokers with "sold or rented out" (V3-6), "Sell with a broker" by area (V4-8), Broker "Ready" in Switch panel with 3 test brokers | PR #204, Live as e2ec559, staging check 210 / 210 pass | see git log
26/12/2026 | Owner rule (one night) | Part 5 Broker panel in 9 phases (5.1 to 5.9), all in one go when he sends the master prompt, each one complete before the next, with 14 rules: DECISIONS.md "Raat ka kaam: Part 5 Broker panel". Then stop for his test | see git log
26/12/2026 | Owner OK: Part 4 (4.1 to 4.7) | He tested the public website and his 3 changes and said OK. 17 of 24 lines of Part 4 and line 12 of Part 3 done; overall 33.6%. Part 5 waits for his "haan" | see git log
26/12/2026 | 4.7 App start, one look, one-line message | `/start` opens the website or the own panel; "Back to Aangan website" in every menu; card and page of a property in every panel are the shared ones of the website (`components/property/`), with heart, state and own buttons; the black message is always one line | PR #200, live as 0c728dd | see git log
26/12/2026 | Owner rule (after his look at the website) | Phase 4.7, his "haan" for all three with our advice: (1) the app opens the website (nobody logged in, customer) or the own panel (all other roles), "Back to Aangan website" in every menu; (2) a property looks in every panel exactly as on the website, card and page, from one shared component, now and later; (3) the black message at the bottom is always one line, everywhere. DECISIONS.md "Owner, 26/12/2026: app start, one look of a property, one-line message" | see git log
26/12/2026 | 4.6 Website: speed, cache, Google | Pages outside the panels carry only their own texts (42 KB packed before, 26 KB now); photos 5 minutes in the net near the visitor; name, line and facts of every page for Google, robots, sitemap (on with SITE_INDEX=on at the launch); speed budget and load test of the website; many visitors at once wait for a free database line instead of getting an error | PR #197 and #198, Live on Render and Vercel (05d1f5f), staging check 202 of 202 on phone and computer, load test 1,000 of 1,000 answered | see git log
25/12/2026 | 4.5 Website: contact after the login | Call, WhatsApp, enquiry, Save, Report lead through login or registration back to the same property and go on by themselves; a customer who is logged in sees saved / asked / own on the website; the number never on the website; daily limit and captcha of 3.7 | PR #195, staging d8fb1fe Live, 200 / 200 pass | see git log
25/12/2026 | 4.4 Website: page of a property | Photos (swipe, bigger), video, price, details, about where, price history, share with a preview, similar ones, sold for 30 days; the owner only as a role; Call and others lead through the login back to the same property | PR #193, staging 0964f59 Live, 200 / 200 pass | see git log
25/12/2026 | 4.3 Website: map view | List / Map on the Properties page: prices on the map in circles of about 500 m, several in one place as one pin, 200 at most; the exact place never leaves the server | PR #191, Live on Render and Vercel, staging check 200 of 200 | see git log
25/12/2026 | 4.2 Website: search and list | Properties page from the LOCKED design: buy / rent, kinds, order, More filters, near me, pincode, 20 on a page; a search finds each word by itself, also in the panels | PR #189, Live on Render and Vercel, staging check 198 of 198 | see git log
25/12/2026 | 4.1 Website: Home and frame | Public website from the LOCKED design: header, footer, bottom bar, Home with search box and newest real properties, Explore, Directory (Coming soon), About, How it works, Contact us (email to Super Admin), cookie line; a visitor reads only open properties (database rule), noindex until the launch | PR #187, staging a532189 Live, 196 / 196 pass | see git log
25/12/2026 | Owner rule (one night) | "Haan" for 4.1 to 4.6 (public website) in one go, with 14 rules: DECISIONS.md "Raat ka kaam: Part 4 public website". Then stop for his test | see git log
25/12/2026 | Owner OK | 2.9, 3.5b, 3.6, 3.7, 3.8, 3.9, 3.10 and 3.10a tested by the owner, OK, locked. Super Admin (basic) 24 / 29, Customer panel 35 / 41; the open lines wait for later Parts. Part 4 planned in 6 phases (PROGRESS.md), waits for his "haan" | see git log
25/12/2026 | 3.10a Records, test accounts, test properties, arrow | Super Admin > Settings > Agreements: every record in full, also of deleted properties; Switch panel: 4 customers, 2 brokers and "Add test properties" (15 of every kind); the round arrow beside the title on every page except Home; fix: two quick taps on the helper's link could say "link over" | PR #183, staging bed1fb1 Live, 184 / 184 pass
25/12/2026 | Owner rule (his answers) | All 26 questions of the Customer panel: as advised. Standing rules: the arrow beside the title on every page of every panel except Home, now and later; test accounts and test properties as many as needed without asking; records of agreements stay for ever; points for friends are never money (Part 11). DECISIONS.md "Owner, 25/12/2026: his answers after the Customer panel" | see git log
25/12/2026 | 3.10 Near me, Undo, no internet, dashboard | Near me in the search (nearest first, about how far), delete with Undo, last opened and saved property without internet, Lite mode, Share on WhatsApp, a big button on every empty screen, the Customer dashboard | PR #181, staging bc105da Live, 182 / 182 pass
25/12/2026 | 3.9 Broker and agreements | Agreement engine (terms, two boxes, versions, end, PDF), My agreements, sell / rent out with a broker, "Add a property for me" by a link; a broker's first Home (agreements, enquiries); Super Admin sees the agreements on the property's page, and the owner's email there again | PR #179, staging f971a48 Live, 180 / 180 pass
25/12/2026 | 3.8 Help | Customer: My requirements (with "Fits now"), home loan, rent agreement and police form (written only on the screen, print / PDF), invite friends with points, report a property, stars for an owner, plan (free places) and help. Super Admin: Reported on Home and in Listings, who and why, "All fine, it stays" | PR #177, staging 8097238 Live, 166 / 166 pass
25/12/2026 | 3.7 Contact | Customer: Call, WhatsApp and Book a visit on the page of a property (captcha, then name and number open for both), Enquiries (for my property / I asked, New / Contacted / Closed, private note, words for everybody who asks, a small number in the menu), visit with yes / no / another time; 10 enquiries and 5 properties a day, changed in Aangan control > Listings | PR #175, staging 6b5c30c Live, 148 / 148 pass
25/12/2026 | 3.6 Finding a property | Customer: Search property (buy / rent, kind, area or road, city, budget, more filters, order), the page of a property for a buyer (last confirmed, save, circle of 500 m instead of the exact place, others like it, a sold one for 30 days), Saved property with Recently viewed; not answered again and again = lower in the search | PR #173, staging 60705ce Live, 142 / 142 pass
25/12/2026 | 3.5b Map: search, right location, provider | Map card: search box (road, area, apartment), "Where I am now" waits for the best answer and says within how many metres; Aangan control > Map: Ola Maps / Google Maps / Free map with code + change log, "Try it here", Reset to default; the free map takes over by itself; pins stay | PR #171, staging 50a745b Live, 134 / 134 pass
25/12/2026 | 2.9 Lock screen, Switch panel | Super Admin / staff: 30 minutes without use = lock screen (server refuses everything), opened by the authenticator code only, 5 wrong codes / 12 hours / closed browser = full login; Manage account > Switch panel: six marked test accounts, one per role, with a bar "Back to Super Admin"; test properties apart from real ones, one tap empties them, a switch turns it all off | PR #169, staging e143960 Live, 132 / 132 pass
25/12/2026 | Owner rule | Yes to all of our advice: lock screen instead of the 30-minute logout and "Switch panel" with marked test accounts (both Phase 2.9), three plans per role in Part 11 (Free only for customers). "Haan" for 2.9, 3.5b and 3.6 to 3.10 in one go with 10 rules: DECISIONS.md "Lamba kaam: Customer panel poora". Two new lines in Part 2, so the overall % goes from 16.8 to 16.4 | see git log
25/12/2026 | Owner OK | 3.5a (both lists) tested by the owner, OK, locked. His ideas for discussion, NOT approved: Super Admin lock screen, "Switch panel" for testing, three plans: DECISIONS.md "Owner, 25/12/2026: ideas to discuss" | see git log
25/12/2026 | 3.5a The owner's second list, after his phone test | Add property: the card with "Missing", Back and Next stands at the end of the page, never over a question; the fold "More information" is gone, all cards open; a draft is deleted completely (with its files) from its card on Home and in My property; back to top = its own row between the end of the page and the bottom bar; greeting: morning, afternoon, evening, night, late night | PR #165, staging a434aed Live, 130 / 130 pass
25/12/2026 | 3.5a The owner's changes after his test | Add property from step 2 on in small cards (red star, "More information", line with what is missing, "?" help in 3 languages, floors as buttons, new needed answers, file limits said); video 4 minutes, 1 to 60 set by Super Admin; no free place = complete draft with the reason, drafts on top of Home; a rented-out property straight to Live again when only rent / deposit changed; no Skip, Back from "Change number" keeps the question, any city may be typed; "back to top" = only the arrow | PR #163, staging af5f31c Live, 130 / 130 pass
25/12/2026 | Owner rule (after his test) | List of changes for Phase 3.5a (Add property form, "?" help, video minutes, draft card, rent straight to Live, no Skip, clear arrow) and 3.5b (map search, location, "Map provider" switch): DECISIONS.md "Owner, 25/12/2026: his test of the night" | see git log
25/12/2026 | Owner OK | 2.8, 3.1, 3.2, 3.3, 3.4, 3.5 tested by the owner, OK; all 7 questions of the night: as advised | see git log
25/12/2026 | 3.5 Rent out, Kisan Mode, industry | Give on rent (rent, deposit, for whom, furniture, Rented), farm land in six short steps (vigha, water, road, private survey number, 7/12), factory / godown / industrial land (load, water, zone, truck), sell / rent switch, own kinds first; fix: Approve / Reject of one listing were squeezed | PR #160, staging ab9407b Live, 128 / 130 pass at first; the 2 others expected the old number of lines on a farmer's Home, test corrected, both pass
25/12/2026 | 3.4 Listings: approval up to Live | Super Admin > Listings (approve / reject, several at once, change owner), Listings card on Home, to-do kind, search, change log; customer: Live 60 days, Renew, "Still available?" every 15 days, offer in talks, Sold, new price; 3 free places, number in Aangan control | PR #158, staging eb18a0b Live, 128 / 128 pass
25/12/2026 | 3.3 Customer: photos, video, PDFs, map | Step "Photos and video": 15 photos (order, cover, logo, GPS taken out), one video of a minute, 3 PDFs only the owner and Aangan see; place on the map (OpenStreetMap, no key); gallery on the property page; files in a private storage with links that end; virus scanner left for the own server | PR #156, staging b15008f Live, 120 / 120 pass
25/12/2026 | 3.2 Customer: add a property | Six steps (kind, place, size + price, details, good to know, describe + check), saved by itself, opens where the member stopped; questions depend on the kind; no phone number, email or link in public texts; "My property" with cards, page, edit, copy, delete | PR #154, staging 68e1f96 Live, 120 / 120 pass
25/12/2026 | 3.1 Customer: start | Customer's Home: the first time four short questions (what, city, phone, where to start; Skip, Back keeps the answers), then the BUY / SELL / RENT switch, remembered on every device, and "About me" with Change. Super Admin > Members: filter "Customer type" and the type on the member's page | PR #152, staging 6b1138e Live, 118 / 118 pass
25/12/2026 | 2.8 Dashboard: the missing parts | From the owner's photos, web and phone, 3 languages, Light and Dark: "My notes" (write, tick, undo; only the writer sees them), calendar with the week strip (a tap on a day shows the work of that day in "To do today"), free From - To dates for "New members" | PR #150, staging 116 / 116 pass
25/12/2026 | Owner OK | Everything built until now, also Back on view-only cards and the questions in registration / login: tested by the owner, OK, locked | see git log
25/12/2026 | Owner rule (dashboard) | "My notes", calendar with week strip and free date range from his photos are approved (Phase 2.8). A tap on a day shows that day's work in "To do today" | see git log
25/12/2026 | Owner rule (free listings) | A customer has 3 free listings; Super Admin can change the number | see git log
25/12/2026 | Owner rule (one night) | "Haan" for 2.8, 3.1, 3.2, 3.3, 3.4 and, with time left, 3.5 in one go, with 10 rules (DECISIONS.md "Raat ki chhoot 25/12/2026"). Photo storage keys are in Render | see git log
24/12/2026 | Back on view-only cards (staging) | PR #146 and #147, website 606da2f Live (API unchanged, 140f0f8); staging browser test 114 / 114 pass (phone 360 + computer) | see git log
24/12/2026 | Back on view-only cards (fix) | Found by the test on the live link: with a keyboard on an Android phone, Escape closed two cards at once. Now only the card on top | see git log
24/12/2026 | Owner OK | "Back asks" and "Reset to default": tested by the owner, OK, locked. Everything built until now is OK | see git log
24/12/2026 | Owner rule (Back, 2 suggestions approved) | Every role, now and later: (1) Back on a card that only shows something, the side menu or the Plus sheet closes only that, the page stays; (2) Back in a half-filled registration ("Cancel registration?") and in the login card after the code went out ("Stop logging in?") asks first. Testing PDF testing/Testing-Guide-2026-12-24-back-cards-login.pdf | see git log
24/12/2026 | Back asks (Terms / Privacy) | Writing a section of the Terms / Privacy: Back asks too; the old silent save into the draft on Back is gone, Save does it. Nightly test follows the new rule | see git log
24/12/2026 | Back asks + Reset (staging) | PR #143, deployed with #144 (Render had stayed on the old version, DECISIONS.md): 140f0f8 Live, 114 / 114 pass on phone 360 and computer. Nightly test: the dashboard flow now searches its member by name (more than one page of waiting members there) | see git log
24/12/2026 | Owner OK | Dashboard, bottom bar, greeting card, "To do today" on a phone: tested by the owner, OK, locked. Phase 2.7 is finished | see git log
24/12/2026 | Owner rule (Back asks) | Every role, now and later: Back in the middle of work in a card, or on a page with changes not saved, asks "Cancel this work?"; No keeps everything, Yes closes only that card (page: goes back). Cards that only show are unchanged. A test enforces it for every new card (CLAUDE.md section 3) | see git log
24/12/2026 | Owner rule (Reset to default) | Aangan control: "Reset to default" for two-step login, devices, demo rules and the 7 ready staff roles; it lists what goes back to what, then code + change log. Every later setting gets it too | see git log
24/12/2026 | Owner (to do today on a phone, greeting) | Phone card "To do today" from his ZIP: one line per kind with count, late part orange, pill "18 late"; a line opens its page, in late mode only the late ones. Greeting card (he likes it, stays): birds in the morning, kite and clouds at noon, birds going home and lamps in the evening, falling stars at night, early morning 5 - 7. Computer unchanged. PR #141, 8ce8364 Live, 114 / 114 pass | see git log
24/12/2026 | Owner (bottom bar, greeting) | The bottom bar always keeps its full width; the arrow to the top has its own row above it. Greeting card: moving sunrise / sun / sunset / moon by the hour, on trial (he says if it stays). PR #139, website ebbd36a Live, 114 / 114 pass | see git log
24/12/2026 | Owner rule (bottom bar, greeting) | After his look on the phone: greeting card of before is back on Super Admin's phone Home; bottom bar higher, only icons, small circle on the chosen tab, every role; the arrow to the top has its own place beside the bar. PR #137, website c4fefb5 Live, 114 / 114 pass | see git log
24/12/2026 | 2.7 Dashboard | Super Admin's Home is the real dashboard from the owner's photos (web and phone, Light / Dark, 3 languages): to do today, number cards, new members, members by role / city / demo, newest members, who changed what; each opens the right page with its filter. Page "To do today" with the whole list. PR #135, staging df0c39a Live, 114 / 114 pass | see git log
24/12/2026 | Owner rule (bottom bar) | The phone's bottom menu with its Plus has the new floating look on every screen for every role and user (CLAUDE.md section 3). Header and side menu stay | see git log
24/12/2026 | Not built (asked back) | From the dashboard photos, not in the PDF: My notes, calendar strip, free date range (DECISIONS.md, Suggestions). Cards of later Parts: list and design in DECISIONS.md "Dashboard: later cards" | see git log

24/12/2026 | Owner OK | The 3 fixes (bottom bar, page behind an open card, full phone and email for Super Admin): tested by the owner, OK, locked. Next: Super Admin dashboard, after his design and his "haan" | see git log

24/12/2026 | Owner rule, 3 fixes (staging) | API + web eb19efd Live; staging browser test 110 / 110 pass (phone 360 + desktop), the Google check is "ok" again; waits for the owner's test | PR #132 eb19efd

24/12/2026 | Google check | The owner logged in with Google while the hourly check of the Google keys still said "fail": the login itself worked. The check asked Google only once an hour, so one lost answer stood as "fail" for an hour. Now a failed check is repeated after 5 minutes | see git log

24/12/2026 | Owner rule (3 fixes) | (1) Phone: the bottom bar always stands at the end of the screen, Light and Dark (it could float higher on a page with little on it). (2) Whole platform, now and later: while a card, question, sheet or drawer is open the page behind does not scroll; it does again when it is closed (`useScrollLock`, a test enforces it). (3) Nothing is hidden from Super Admin: full phone numbers in Phone number changes > Decided, full emails in Members, Approvals, Demo, Search and "close duplicate", also of closed accounts; staff still see the shortened number in Decided. Testing PDF testing/Testing-Guide-2026-12-24-card-scroll-full-data.pdf | see git log

24/12/2026 | Owner OK | Phone design of "Aangan control": tested by the owner on his phone, OK, locked. Next: Super Admin dashboard, after his design and his "haan" | see git log

24/12/2026 | Aangan control on a phone (staging) | Web 595f1e3 Live (API unchanged, 0dcc2e1); staging browser test 108 / 110 pass (phone 360 + desktop). The other 2 are one test (phone and computer): the hourly check of the Google login keys on the API said "fail" at 10:20 UTC. The API was not changed by this work; being watched | PR #130 595f1e3

24/12/2026 | Aangan control on a phone: new design | From the owner's 16 phone photos (design-reference/superadmin-control-phone): Demo, Phone number changes, RERA numbers, Categories and cities, Staff, Super Admins are lines of one card on a phone and tablet; a tap opens a card in the middle with the facts and the buttons. Only the look and one tap more; the computer is unchanged, no API or database change. The dashboard design comes from the owner. Testing PDF testing/Testing-Guide-2026-12-24-aangan-control-phone.pdf | see git log

24/12/2026 | Owner rule (LOCKED) | Claude Code designs the UI of every new panel and functionality itself, web and phone, finished the first time, to fit the job of the screen; the owner sends no more photos / ZIPs (CLAUDE.md section 23). Also for the Super Admin dashboard and the phone screens of "Aangan control" | see git log

24/12/2026 | Owner OK | New design of "Aangan control" on a computer: tested by the owner, OK, locked. Phone design waits for his phone photos | see git log

24/12/2026 | Aangan control: new design (staging) | Web 6ae7e56 Live (API unchanged, 0dcc2e1); staging browser test 110 / 110 pass (phone 360 + desktop) | PR #126 6ae7e56

24/12/2026 | Aangan control: new design (computer) | From the owner's 12 photos (design-reference/superadmin-control): Demo, Phone number changes, RERA numbers, Categories and cities, Staff, Super Admins are now one card with a table on a computer (1200px and wider). Only the look changed. The android photos were the same files as the web ones, so the phone screens stay as before until phone photos come. Testing PDF testing/Testing-Guide-2026-12-24-aangan-control-design.pdf | see git log

24/12/2026 | Settings order (staging) | Web fe40f0d Live (API unchanged, d095f21); staging browser test 108 / 108 pass (phone 360 + desktop) | PR #122 fe40f0d

24/12/2026 | Owner OK | Settings order (Aangan control first, Settings in the side menu) and RERA "Give again": tested by the owner, OK, locked | see git log

24/12/2026 | RERA "Give again" (staging) | API + web 0dcc2e1 Live; staging browser test 108 / 108 pass (phone 360 + desktop) | PR #123 0dcc2e1

24/12/2026 | RERA "Give again" (owner yes) | RERA numbers > Decided: a badge that was taken away can be given back with one tap; the member does not have to send the number again. Testing PDF testing/Testing-Guide-2026-12-24-rera-give-again.pdf | see git log

24/12/2026 | Owner OK | Phase 2.3, 2.4, 2.5, 2.6, Search of 2.7 and the invite with one role: tested by the owner, OK, locked. Part 2 = 17 / 27, Overall 11.3% | see git log

24/12/2026 | Owner rule (Settings order) | Super Admin's Settings: "Aangan control" first (computer: left column; phone: on top, then Legal, theme), the theme card in its old place; "Settings" under Members in the side menu of the computer. Only places changed; other roles as before. Testing PDF testing/Testing-Guide-2026-12-24-settings-order.pdf | see git log

24/12/2026 | Invite shows one role (staging) | Web 012fd7f Live (API unchanged, d095f21); staging browser test 108 / 108 pass (phone 360 + desktop). First CI run: 4 desktop tests stopped at the login ("Send OTP" stayed off, captcha); the same commit run again: all green. The email provider check on staging said "fail" around 04:55 UTC and "ok" again by itself at about 05:03 UTC | PR #120 012fd7f

24/12/2026 | Owner rule (invite shows one role) | Registration from a demo invite link shows only the role of the invite, already chosen and fixed; the other roles and the warning "Your invite works only for" are gone. Normal registration unchanged. No API or database change; Testing PDF testing/Testing-Guide-2026-12-24-invite-role.pdf | see git log

24/12/2026 | 2.7 Search (staging) | API + web d095f21 Live; staging browser test 108 / 108 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-24-phase-2.7-search.pdf. The night permission of 24/12/2026 is used up: from now on every phase needs the owner's "haan" again | PR #118 d095f21

24/12/2026 | 2.7 Search only | Super Admin: a search box on Home opens "Search": members (name, start of the email, all 10 digits of the phone, RERA number), Super Admins and staff, demo invites (code, note), categories, cities and areas in 3 languages. Tabs with a number, only for what was found; the search stays when a result is opened and one comes back. Behind the one SearchService (PostgreSQL now). No database change. The dashboard of 2.7 is not started (waits for the owner's photo) | see git log
24/12/2026 | 2.6 (staging) | API + web 978feb4 Live; staging browser test 104 / 104 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-24-phase-2.6-lists-rera.pdf | PR #117 978feb4

24/12/2026 | 2.6 Categories and cities, RERA badge | Super Admin > Settings: "Categories and cities" (property types, vendor types, cities and the areas of a city: add, change the name in 3 languages, take out / bring back; starts with the types of the PDF and Junagadh, no areas yet) and "RERA numbers" (Waiting / Decided). Builder / developer: Manage account > RERA number; Super Admin or staff with that right gives the Verified badge, refuses or takes it away with a reason. The same RERA number on two accounts that both had a demo = red mark for Super Admin. Database: only two new tables list_entries, rera_numbers | see git log
24/12/2026 | 2.5 (staging) | API + web f20057c Live; staging browser test 96 / 96 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-24-phase-2.5-staff.pdf. The first CI run of the PR was red (Cloudflare's captcha box did not load on that machine); the same commit was green on the second run | PR #116 f20057c

24/12/2026 | 2.5 Staff, staff roles, phone number changes | Super Admin > Settings: "Staff" (people: add with name + email + role, another role, reset two-step login, close / open access; roles: the 7 of the PDF + own ones, 22 rights with ticks, scope own / company / all) and "Phone number changes" (Waiting / Decided). Member: Manage account > phone > Change = a request; Super Admin or staff with that right approves or refuses with a reason; once in 90 days; the old number stays used for the one-demo rule. Staff rights work at once, checked on the server. Database: only new tables staff_roles, phone_changes and one new column | see git log
24/12/2026 | 2.4 (staging) | API + web 654e771 Live; staging browser test 88 / 88 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-24-phase-2.4-security.pdf | PR #115 654e771

24/12/2026 | 2.4 Security, change log, second Super Admin | Super Admin > Settings: "Security" (two-step login a must per role, number of devices per role 1 to 5; a change works from the next login, starts exactly as before: all roles off, customer 2, others 1 phone + 1 computer), "Super Admins" (add with name + email, close / open access, never your own), "Who changed what" (read only, by day, group + name search). A Super Admin or staff account that is not Active can no longer use any admin route. Only one new index in the database | see git log

24/12/2026 | 2.3 (staging) | API + web b59c520 Live; staging browser test 80 / 80 pass (phone 360 + desktop). The logged-in part is tested in the E2E, not on staging (a robot cannot pass the real captcha) | PR #114 b59c520

24/12/2026 | 2.3 Demo control | Super Admin > Settings > Demo: who has a demo (running, ends in 3 days, ended, waiting), one member's own days (more, fewer, end, give again, Active), rules for new members (ON / OFF, start at registration or approval, days for all roles and per role), "Apply to running demos" with the numbers first, invite links / codes with a public page /invite. Starts exactly as before (ON, at registration, 7 / 10 / 10 / 7 days). Only new columns / table in the database | see git log

24/12/2026 | Owner rule (one night) | "Haan" for Phase 2.3 to 2.6 and the Search of 2.7 in one go, with 10 rules (DECISIONS.md "Raat ki chhoot 24/12/2026") | see git log

23/12/2026 | Owner rule (list: built / left) | New PDF docs/Aangan-Kya-Bana-Kya-Baaki.pdf: every panel, what is built, what is left, in which order; updated after every phase. Count of Part 1 corrected: 36 lines, not 35 (28 done), so Part 1 = 78% and overall = 8.6% (was 8.8%; nothing was undone) | see git log

23/12/2026 | Idle logout fix (staging) | API + web cac8a9c Live; staging browser test 74 / 74 pass (phone 360 + desktop). The logged-in part is tested in the E2E, not on staging (a robot cannot pass the real captcha) | PR #111 cac8a9c

23/12/2026 | Fix: idle logout of Super Admin / staff (owner yes) | An open panel's own checks and list refreshes no longer count as use, so 30 minutes without a person = logged out, also when the live line is down or new members come in; reading / typing now does count as use. No screen changed. API, unit and E2E tests | see git log

23/12/2026 | Owner OK | Phase 2.2b tested by the owner and OK, locked. The real Google translation is checked when the owner sets GEMINI_API_KEY (optional) | see git log

23/12/2026 | Owner rule (Part 10 list) | Two new lines: switch of the translation company (approved), and Super Admin adds a member himself (first explain the flow, build only after his yes). No code | see git log

23/12/2026 | 2.2b by hand (staging) | API + web ae3232f Live; staging browser test 74 / 74 pass (phone 360 + desktop) | PR #109 ae3232f

23/12/2026 | 2.2b all three languages by hand (Owner rule) | The free translation may end one day: every section of the Terms / Privacy first asks "Automatic" (only English) or "I write all three myself" (English, Hindi, Gujarati by hand, needs no translator) | see git log

23/12/2026 | 2.2b translator without a card | The owner has no credit card, and Google Cloud Translation wants one: the translator is now Google Gemini (key from Google AI Studio, free, no card). Render setting GEMINI_API_KEY instead of GOOGLE_TRANSLATE_KEY. Screens unchanged | see git log

23/12/2026 | 2.2b (staging) | API + web 4ce8479 Live; staging browser test 74 / 74 pass (phone 360 + desktop). Real Google translation not tested yet: the owner's GOOGLE_TRANSLATE_KEY is missing (health: translation off). Nothing was published on staging: version 2 is live. The two CodeQL warnings of 2.2a (policy-editor.service.ts, "prototype-polluting assignment", not reachable: only "terms" / "privacy" are accepted) are not in the new code any more; to be confirmed on the GitHub page. Testing PDF testing/Testing-Guide-2026-12-23-phase-2.2b-english-only.pdf | PR #106 4ce8479

23/12/2026 | 2.2b Terms / Privacy in English only | Super Admin writes only English; Hindi and Gujarati are translated automatically (Google Cloud Translation behind an adapter, only new lines, stops before the free amount ends); preview shows all three languages; publish asks "All members agree again" or "Small fix, do not ask again". Needs GOOGLE_TRANSLATE_KEY in Render; without it the English is saved and publishing waits | see git log

23/12/2026 | Owner rule (Terms / Privacy) | (1) Writes only English, Hindi and Gujarati by themselves; (2) preview of all three languages stays, only to read; (3) small fix (spelling, test section) can be published without asking members again | see git log

23/12/2026 | Phase 2.2a closed | Owner tested Phase 2.2a: OK, locked | see git log

23/12/2026 | 2.2a (staging) | API + web 1bc25e7 Live; staging browser test 74 / 74 pass (phone 360 + desktop; one new test first counted the right 401 of the live line as an error, test corrected). Nothing was published on staging: version 2 is live. Testing PDF testing/Testing-Guide-2026-12-23-phase-2.2a-terms-privacy.pdf | PR #104 1bc25e7

23/12/2026 | 2.2a Terms / Privacy edit | Super Admin > Settings > "Edit Terms & Privacy": both texts section by section in English, Hindi and Gujarati; saved as a draft only he sees; preview with the changed sections marked; publish with a fresh authenticator code = a new version, every old version stays for ever and can be opened; every member agrees again. The texts now come from the database (version 2 = exactly the text that was live). Also fixed: the tick boxes on "Our terms have changed" were stretched | see git log

23/12/2026 | All work so far | The owner tested everything built up to today (Part 1, Phase 2.1, Phase 2.2): OK, locked |

23/12/2026 | Owner rule (closed account) | An account closed as a duplicate can be opened again by Super Admin for 30 days; built in Part 10 with the PDF's 30-day restore |

23/12/2026 | Phase 2.2 closed | Owner tested all of Phase 2.2 and the 4 changes: OK, locked. Part 2 = 6 / 26 lines, overall 8.2%. Next: Phase 2.2a, after the owner's yes |

23/12/2026 | Phase 2.2, 4 changes (staging) | API and web 1923f3b Live; staging browser test 66 / 66 pass (phone 360 + desktop) | PR #99 1923f3b

23/12/2026 | Owner rule (Phase 2.2, 4 changes) | (1) Backup codes: Save as PDF / TXT / both; (2) no login card for a moment around the two-step check (Google login); (3) Suspend = for some days, opens by itself; Block = until Super Admin opens it; own message for each; (4) "Choose action": Open again, and a number on every button | see git log

23/12/2026 | Phase 2.1 closed | Owner tested Phase 2.1 and everything up to today: OK, locked. Part 2 = 4 / 26 lines, overall 7.6%. Next: Phase 2.2 (owner said yes) in a new chat |

23/12/2026 | Back button bug (staging) | Web b3ea5e8 Live (API unchanged, 478faf9); staging browser test 66 / 66 pass, and the browser's own Back on the live site (4 to 12 presses) never left the panel | PR #94 b3ea5e8

23/12/2026 | Back button bug (found by the owner) | Quick Backs, or Back while "Log out?" was open, could leave the app for Google's page or the login card, still logged in. The question now stays until Yes or No. Same hold on the authenticator card | see git log

23/12/2026 | Back button (staging) | Web 932e0b9 Live (API unchanged, 478faf9); staging browser test 66 / 66 pass (phone 360 + desktop) | PR #92 932e0b9

23/12/2026 | Owner rule (Back button) | Back on the last panel screen asks "Log out?" (No = stay, Yes = log out) instead of showing the login card; every role, web and Android app; /login opens the panel when already logged in. CLAUDE.md section 3 | see git log

23/12/2026 | 6 changes | Owner checked all 6: OK |

23/12/2026 | 6 changes (staging) | Web 2e458f4 Live (API unchanged, 478faf9); staging browser test 64 / 64 pass + the 6 changes checked on the live screens (phone 360 + desktop). The login staging test now waits for Cloudflare's box to open: 2 of 60 robot taps were lost while it moved the card | PR #90 2e458f4

23/12/2026 | Owner rule (6 changes) | (1) Login title centred; (2) no Delete account for Super Admin / staff; (3) no new OTP while the email is still the same (Login, Registration, Settings); (4) Terms / Privacy: "Back to dashboard" when logged in; (5) Super Admin menu: Home, Approvals, Members; (6) Manage account is its own page, apart from Settings, for every role. New phase 2.2a: Terms / Privacy editor. CLAUDE.md section 3 | see git log

22/12/2026 | Email lock, Settings (staging) | Web 36a3b3d Live (API unchanged, 478faf9); staging browser test 62 / 62 pass + the Settings lock checked on the live screen (phone 360 + desktop) | PR #88 36a3b3d

22/12/2026 | Owner rule (email lock, Settings) | Settings > Change email: the new email is locked after Send code; only "Edit email" opens it | see git log

22/12/2026 | Email lock (staging) | Web 188d4f4 Live (API unchanged, 478faf9); staging browser test 62 / 62 pass + the lock checked on the live screens (phone 360 + desktop) | PR #86 188d4f4

22/12/2026 | Owner rule (email lock) | Login and Registration: after Send OTP / Send code the email field is locked; only "Change email" opens it. Registration: also locked once verified. CLAUDE.md section 3 (Forms) | see git log

22/12/2026 | Dates (staging) | Web aa7094a Live (API unchanged, 478faf9); staging browser test 62 / 62 pass (phone 360 + desktop) | PR #84 aa7094a

22/12/2026 | Owner rule (dates) | Every date everywhere is written 17/12/2026 (day/month/year in numbers, two digits), in all three languages: screens, Terms / Privacy, emails, owner pages, guides, Testing PDFs. No month names. CLAUDE.md section 3 | see git log

22/12/2026 | Owner rule (Approvals design + Members) | Approvals exactly like the owner's 4 photos (web + phone, Light + Dark) with "Approve selected"; Members: the 4 top cards are tappable, on a phone all members in one card, on web Action in the middle and a round arrow instead of the 3-dot menu; the email under the name always one line | see git log

22/12/2026 | 2.1 Approvals design (staging) | API + web 478faf9 Live; staging browser test 62 / 62 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-22-phase-2.1-approvals-design.pdf | PR #82 478faf9

22/12/2026 | 2.1 page numbers (staging) | API + web aa3f145 Live; staging browser test 62 / 62 pass (phone 360 + desktop) | PR #81 aa3f145

22/12/2026 | Owner rule (page numbers) | Under every list the page numbers (1, 2, 3 ...) are always shown, exactly in the middle, also when there is only one page; next to them how many records per page. Before, they were hidden with one page | see git log

22/12/2026 | Owner rule (dashboard) | Every panel's dashboard is the last phase of its Part, only with real data; no card for a feature that is not built; a later Part adds its own card. Super Admin: first dashboard at the end of Part 2, the rest in Part 10; the owner gives a photo first. CLAUDE.md section 6 | docs

22/12/2026 | Owner rule (way of working) | Never start a new phase or job without the owner's "haan". The last message of every job: next job, model + effort, new chat or not, what is needed from the owner. CLAUDE.md section 19 | docs

22/12/2026 | 2.1 new design (staging) | API + web b802cdc Live; staging browser test 62 / 62 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-22-phase-2.1-members-design.pdf | PR #79 b802cdc

22/12/2026 | Owner rule (V5-33, 34, 35) | New dev PDF v5 with points 33-35 and 4 locked photos (design-reference/superadmin-members). Super Admin > Members in the new design (4 cards, orange strip, table on computer, card per member on phone, review card in the middle, "Full details" line on phone, ⋮ menu on computer); page numbers + records per page (10 / 20 / 50 / 100, remembered) in Members and Approvals; rule for the UI of every future screen | see git log

22/12/2026 | 2.1 (test fix) | The nightly full E2E was red since 18 Dec: the Hindi test still looked for the old phone Home title (the greeting card of 1.11c replaced it). Test corrected; the product was right | see git log

19/12/2026 | Owner (Sentry on) | Owner made the free Sentry account (EU data region, 2FA) and set the keys: Render SENTRY_DSN (project node-nestjs) and Vercel NEXT_PUBLIC_SENTRY_DSN (project aangan-web, Production + Preview, redeployed). API started with it; the website CSP now allows the Sentry address and the site tries to send. PROGRESS Part 1 line 30 done, 28 / 35, overall 6.4% | docs

21/12/2026 | Owner rule (2FA recovery) | Owner said yes: backup codes + Super Admin reset of a member's 2FA, in Part 2 (new line 24) | docs

20/12/2026 | Owner QA | Owner tested the 19 Dec owner-rule changes and Sentry by hand: OK. Everything built so far is owner OK. Company details and deleting the 5 old branches stay pending (owner, later) | docs

20/12/2026 | Owner rule (guide without pictures) | Owner guide Aangan-Kaise-Chalta-Hai: from now on no screenshots, only how the functionality works in words (old pictures stay). Nothing extra without the owner's permission; in doubt ask first. CLAUDE.md section 22 | docs

19/12/2026 | Owner rules (staging) | API + web b4d2c52 Live (both new migrations applied before start); staging browser test 56 / 56 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-19-owner-rules.pdf | PR #68 b4d2c52

19/12/2026 | Owner rule (QA) | Owner tested everything up to 1.12 himself and said OK; Sentry on hold. PROGRESS Part 1 27 / 35, overall 6.2% | docs

19/12/2026 | Owner rule (email code) | OTP email: code on one line on every phone; "double tap" hint removed (long press selects the code; it is also in the subject) | see git log

19/12/2026 | Owner rule (reserved email) | After an email change the old email stays reserved for that account for ever: no new account (EMAIL_RESERVED), no other member; the same account may take it back; only Super Admin frees it (Part 2). After the final delete (later) the email / phone may make a new account but never a second demo | see git log

19/12/2026 | Owner rule (staging test accounts) | One-time migration clears the owner's deleted / locked test accounts on staging (email / phone free again; consents, audit, demo memory kept) | see git log

19/12/2026 | Owner rule (guide + checklist) | New living owner guide docs/Aangan-Kaise-Chalta-Hai.pdf (every screen, how to check; updated every phase) and docs/SaaS-Common-Checklist.pdf (common rules for any new product); CLAUDE.md section 22 | see git log

18/12/2026 | 1.12 (staging) | API a993f0f + web 23f0033 Live; staging browser test 56 / 56 pass (phone 360 + desktop); Testing PDF testing/Testing-Guide-2026-12-18-phase-1.12-security-live-sync.pdf | docs PR

18/12/2026 | 1.12 | Security pass + live sync base: strict CSP (nonce per request), request ID + JSON logs + scrubbed errors, audit log base (one writer, no personal keys, request ID, every Super Admin / staff change), Sentry (API + website, only with SENTRY_DSN), live line /api/v1/live (SSE: logout everywhere, device lock, lock, delete reach open screens at once), idempotency keys on member write routes, retry on outside calls, CI speed budget (API p95 + phone Slow 4G page test); fixes the same day: offline page script in its own file (Semgrep), service worker CSP allows own-site fetches (staging E2E caught it) | PR #65 a993f0f, PR #66 23f0033

17/12/2026 | Owner rule (OTP had) | Codes per address per hour: email 10, SMS 5 (V5-20 said 5 for all). Only codes never typed in correctly count; a code used for a working login / registration does not. 30 s gap, 5 min expiry, 5 wrong = 15 min stop stay | see git log

17/12/2026 | Owner rule (2-step Back) | On the two-step check card, browser / Android Back and Cancel first ask "Stop logging in?" (No, stay = card stays, nothing to redo; Yes, stop = login cancelled), en / hi / gu, locked dialog style | see git log

17/12/2026 | 1.1-1.10 (owner OK) | Owner tested everything built so far by hand (login, registration, dashboard, Settings, device lock with Google + authenticator, 2FA) and said OK; PROGRESS Part 1 lines 6, 23, 24 done (24 / 35) | see git log

17/12/2026 | GitHub | Repo public: CodeQL job in security.yml, owner turned on secret scanning + push protection + Dependabot alerts and main branch protection (PR needed, 5 required checks, no bypass); CI: push only on main, docs-only PRs skip jobs, one gate check "CI passed" | see git log

17/12/2026 | 1.10 (owner test fixes) | Owner test: (1) "Code expired" now names the button to tap ("Tap Resend" / "फिर भेजें" दबाएं / "ફરી મોકલો" દબાવો), en / hi / gu. (2) Bug: the "Aap nahi the?" email lock link used CORS_ORIGINS (empty on staging) and fell back to localhost; it now takes the website address from GOOGLE_REDIRECT_URI. API test checks the link address. Phone + computer both logged in = right (1 phone + 1 computer allowed) | see git log

17/12/2026 | 1.5a-b (owner OK) | Owner tested input focus, login screen fixes and Login method and said OK; PROGRESS line 15b done | see git log

17/12/2026 | 1.8 (owner OK) | Owner set SUPPORT_PHONE on Render (Call + WhatsApp work), tested by hand, said OK | see git log

17/12/2026 | 1.8 (staging) | Merged (#42), Render + Vercel Live b985988 (health ok), staging browser check 34 / 34 (/app/customers, /app/plan, support contact added), Testing PDF 1.8, PROGRESS + OWNER-STATUS + DECISIONS | see git log

17/12/2026 | 1.8 | Panel shell for every role (locked layout: side menu, header, bottom bar with Add + Menu, drawer, profile menu), account state screens (demo days left banner / trial card, Pending, Blocked, Demo ended -> plan screen) with Call + WhatsApp from the support number (env SUPPORT_PHONE / SUPPORT_WHATSAPP), API demo info + DEMO_EXPIRED at once + GET /support/contact + member email, Coming soon pages, en / hi / gu, Light / Dark, unit + API + E2E tests | see git log

17/12/2026 | 1.7b (owner OK) | Owner tested the captcha width and button fixes on staging and said OK | see git log

17/12/2026 | 1.7b (staging) | Merged (#39), Vercel Live 3bec24b (API unchanged, 67ab93f, health ok), staging browser check 28 / 28 (captcha width + buttons at 320 / 360px added), Testing PDF 1.7b, PROGRESS + OWNER-STATUS | see git log

17/12/2026 | Owner rule (Login fixes) | The security check box is size "flexible" on every screen, as wide as the card (never the half-width compact box). "Send OTP" and "Continue with Google" stay disabled (light) until the captcha says Success, and turn off again when the token expires until a new Success; on load failure the clear message + "Check again" stay as before. "Ho gaya" only together with the staging Done checklist. Registration "Send code" follows the same rule (small fix, V5-28) | see git log

16/12/2026 | 1.7 (staging) | Merged (#33), Render + Vercel Live 5fa89f8 (health, captcha, email, Google ok), staging browser check 24 / 24 (register page + both steps added), Testing PDF 1.7, PROGRESS + OWNER-STATUS + DECISIONS | see git log

16/12/2026 | 1.7 | Registration (V3-2, Common p3, V5-20, V5-21): locked 2-step /register (role + 2 separate consent boxes; name, +91 phone, email code, city; Back / Cancel), en / hi / gu, Light / Dark, pixel-checked with the locked file. API POST /auth/register: proved email only (code, or a login that found no account: 15-minute encrypted ticket, Google linked), one role per account, consent rows with policy version, phone unique (keyed hash) + encrypted, Gmail normalised, disposable refused, device id saved, demo days from Super Admin setting (default ON: Broker 7, Builder 10, Developer 10, Vendor 7; Customer active), second demo on the same phone / email / device = pending + review flag (append-only demo_grants). Login "Create account" opens /register. English disposable-email line shortened to "Use another email address." (one line in the 360px registration box) | see git log

16/12/2026 | 1.7 + 1.7a (owner OK) | Owner tested registration and the login / registration fixes on staging and said OK; PROGRESS Part 1 lines 16, 17, 19, 20 done (Part 1 50%, Overall 4%); line 18 waits for the re-consent screen (1.9) | see git log

16/12/2026 | 1.7a (staging) | Merged (#36), Render + Vercel Live 67ab93f, staging browser check 24 / 24, Testing PDF 1.7a, PROGRESS + OWNER-STATUS | see git log

16/12/2026 | Owner rule (after 1.7 test) | No red console line for normal answers (no account, wrong code, wait: 200 + refused for the website); login "Create account" shown once; registration step 1 and step 2 go on by themselves when complete (buttons still work); "email / number has an account" told right after the email is verified (not before: privacy); a half-filled login / registration card clears after 2 minutes idle (5 minutes after a code is sent), and the login-proven email is forgotten too | see git log

16/12/2026 | Owner rule (owner OK) | Owner checked the one-line error messages and the neutral disposable-email text on staging and said OK (well done) | see git log

16/12/2026 | Owner rule | Error messages: (1) the temporary-email answer no longer says "temporary" (neutral: "Please use another email address.", en / hi / gu), so users do not see that throwaway mail is targeted; (2) every error line (red box, captcha error) is ONE line on phone (360px) and web in all 3 languages: all texts shortened, new OneLine component (no wrap; shrinks a little only as a last safety net), E2E checks every message at 360px + 1280px | see git log

16/12/2026 | 1.6 (owner OK) | Owner tested Google login, cancel, no-account message and captcha kept on language / theme switch on staging and said OK; PROGRESS Part 1 line 15 done (Part 1 38%, Overall 3%) | see git log

16/12/2026 | 1.6 (staging) | Merged (#28), Render e1d9bf9 Live with google: ok, Vercel Live, staging browser check 20 / 20, Testing PDF 1.6, PROGRESS + OWNER-STATUS | see git log

16/12/2026 | 1.6 | Google login (real, own server, OpenID Connect code flow + PKCE + state + nonce): "Continue with Google" on the locked login screen (captcha first, Remember me kept through Google, Google screen in the page language), callback on the website address -> /app or back to /login with the reason (en / hi / gu); account by Google id (keyed hash, new column users.google_subject_hash) or normalised email, first login links it; GOOGLE_CLIENT_ID / _SECRET / _REDIRECT_URI required on staging / live, startup + hourly key check. Small fix (owner): a solved captcha is kept when language or theme changes (no second tick). API, unit and E2E tests (test-only Google stand-in) | see git log

16/12/2026 | 1.5e (owner fix) | Login email hint on one line on phones (owner): no wrap, size shrinks a little only below ~370px wide; English text shortened to "Enter a correct email, e.g. ramesh@gmail.com" (Hindi / Gujarati already fit) | see git log

16/12/2026 | Owner rule (V5-28, V5-21) + 1.5e | Validation rule for the whole app: one shared schema `packages/validation` (@aangan/validation) used by the website and the API (the API never trusts the page). Email: any real email (not only Gmail), trimmed, max 254, strict format; temporary / disposable domains refused by the server (EMAIL_DISPOSABLE, list of 11,752 domains in apps/api/data, CC0); Gmail dots / +tag normalised (already, now from the shared schema). Phone: +91, only digits can be typed, never more than 10, first digit 6-9 (`PhoneField`). OTP: only 6 digits. Every form: Submit off until required fields are filled and right, a short hint under each wrong field after leaving it (en / hi / gu); components `EmailField`, `PhoneField` + TextField. Login now: Send OTP off until the email is right, the big red box for a wrong format is gone (small hint under the email field after leaving it; the red box stays only for server answers) | see git log

16/12/2026 | Owner rule (V5-24) | Rate limits for India's shared IPs (CGNAT: thousands of Jio / Airtel / VI / BSNL users on one IP): per-IP limits made very loose (any route 3000 / min, login 600, Send OTP 300, Verify OTP 600); the real limits stay per account (240 / min from any IP) and per email (30 s, 5 per hour, 5 wrong = 15 min lock). Behind Cloudflare the real visitor IP is read from CF-Connecting-IP (env TRUST_CF_CONNECTING_IP=true; off on staging because Vercel + Render are in front, on for Hostinger behind Cloudflare). Staging load test (small version) result in the Testing PDF | see git log

16/12/2026 | Owner rule | Vercel build waits for the API max 30 minutes (was 10); after 30 minutes the build fails with a clear message and the owner is told; otherwise nothing is reported | see git log

16/12/2026 | 1.5d (fix) | Small fix (V5-28): on a 360px phone the Cloudflare box (its "flexible" size is at least 300px wide) went past the card; when the space is narrower than 300px the compact box is used | see git log

16/12/2026 | 1.5d (fix) | "Create account" next to the no-account message: 44px tap area (V5-28). Deploy of #21: Render took about 14 minutes, the Vercel build stopped after its 10-minute wait as designed (no hang); this commit (web change) builds the website again | see git log

16/12/2026 | Owner rule (V5-24) | Rate limits: every route per IP (120 / min) and per logged-in session from any IP (240 / min); stricter per IP on login (20), Send OTP (10), Verify OTP (20), on top of the per-email OTP rules (30 s, 5 per hour, 5 wrong = 15 min lock); all from env RATE_LIMIT_* (defaults in config, none in routes); over the limit = 429 TOO_MANY_REQUESTS + retryAfterSeconds, website says "Too many tries. Please wait N seconds" (en / hi / gu); Super Admin alert in the log (many login / OTP tries from an IP; too many requests = possible scraping / bulk download), once per 15 min per IP / session; health check never limited; Redis counters for several servers in Part 12 item 5 | see git log

16/12/2026 | Owner rule (V5-28) | OTP box: the 6th digit or a pasted code verifies by itself, only one request at a time (Enter / button cannot send it twice); Verify stays visible, off until 6 digits; "Verifying…" (en / hi / gu) in the note line under the box while it runs (the button keeps its size so all 6 digits stay visible in Gujarati / Hindi); wrong / expired / locked code empties the box, cursor goes back, Verify off until a new code; one-time-code + numeric keyboard (already there); maxLength removed so a pasted "123 456" works | see git log

16/12/2026 | Owner rule | Work end to end without asking for permission or "OK" in between (code, green CI, merge, deploy, staging Playwright, Testing PDF + OWNER-STATUS, then one message); ask only for a key / account, a decision not in the PDF, or delete / money / live data (CLAUDE.md section 19) | see git log

16/12/2026 | Owner rule | Note, not built now: "Apna SMTP" email provider (Gmail App Password / own domain mail) + Super Admin switch Brevo / Apna SMTP with a "Test email bhejo" button, in Part 12 (Hostinger launch) because Render free blocks SMTP ports; PROGRESS Part 12 item 17, OWNER-STATUS "Aage kya banega" | see git log

16/12/2026 | Owner rule | Monitoring: GET /api/v1/health/ready shows `captcha` and `email` (ok / fail / off / pending) from a check of the active providers' keys at start and every hour; fail = "SUPER ADMIN ALERT" in the log (real alert in Part 10, notifications); OWNER-STATUS.md "Yaad rakhne wali tareekhein" (Brevo SMTP key expiry 15 Dec 2027, 90 days without email also stops it; Turnstile key change: Render first, then Cloudflare) | see git log

16/12/2026 | Owner rule + 1.5d | Login small fixes (owner, Phase 1.5): expired code empties the code box, "Resend" shows a countdown ("Resend in 25s", en / hi / gu) and works after the server's 30 s wait; no account: still no check before the code (V5-24, no account enumeration), after a correct code "No account uses this email." + "Create account" button ("Coming soon" until Registration, Phase 1.7, which opens with this email already verified, valid 15 min); Turnstile expiry auto-refresh + "Check again" were already built (1.5b), no change. Staging Send OTP 400 (16 Dec) was the Render TURNSTILE_SECRET_KEY not matching the site key (Cloudflare: invalid-input-secret), owner replaced it; no code change | see git log

16/12/2026 | Owner rule | Deploy hang fix: the Vercel build waits for the API only when the commit changes the API code, max 10 minutes, then fails with a clear message; Render deploys on every main commit (its "checks pass" mode waited for Vercel, Vercel waited for it); case added to CLAUDE.md section 18 point 1 | see git log

16/12/2026 | 1.5c (fix) | Owner staging test failed: login-options 404 (website went Live before the API: Vercel now waits for the API, apps/web/scripts/wait-for-api.mjs), Send OTP 400 after Turnstile "Success" (the server no longer sends the visitor IP to Cloudflare, which can differ behind Vercel + Render; Cloudflare's reason is now in the answer and the log), /app showed a 401 in the console when logged out (new always-200 GET /api/v1/auth/session), /register 404 ("Create account" shows "Coming soon" until Phase 1.7), favicon added; E2E now runs the real Turnstile widget + server check with Cloudflare's testing keys; staging browser check `pnpm --filter @aangan/e2e e2e:staging` | see git log

16/12/2026 | Owner rule | "Done ki checklist" before every "ho gaya" (CLAUDE.md section 18): new version Live on Render and Vercel (API first, then web, health ok); real browser test on staging (every button / flow, all API calls 2xx, no console error from our code); no 404 (unbuilt page = link off or "Jald aa raha hai"), favicon; Turnstile E2E with Cloudflare testing keys, real keys on staging; phone 360px + desktop, Light + Dark screenshots in the Testing PDF; only then "ho gaya" + Testing PDF. Credits: easy work on low effort / cheaper model, high only for hard work. Every Phase in a new chat; Claude Code tells the owner when | see git log

15/12/2026 | 1.5b | Login screen fixes (owner rule below): one card (title, Google, email, security check, Remember me, Send OTP, divider, New here + Terms); Cloudflare security check always visible between Email and Remember me, expired token resets by itself, failed / not loaded = "Check again" button, fresh check after every Send OTP; Remember me ticks only from its box (44px tap area); browser autofill keeps the field colours (Light / Dark, all inputs, global.css); Login method (V5-27) backend: Super Admin setting `login.method` (email / phone / both, default email, 2FA + change log, phone / both only with a working SMS provider: none now), GET /auth/login-options, phone mode stops member email login (LOGIN_METHOD_OFF), Super Admin / staff never blocked; login screen hides Google in phone mode; new dev PDF v5 in docs/ (points 25-28); tests (API both databases, unit, E2E phone + desktop) | see git log

15/12/2026 | Owner rule | New dev PDF v5 (point 25 update, 26, new 27 "Login method" and 28 "small UI fixes") replaces docs/Aangan-Panels-aur-Functionality-v5.pdf. Login screen fixes in Phase 1.5: 1) one card under "Back to website" (no 2 separate cards), locked colours / fonts / components; 2) Turnstile box always visible under Email, above Remember me; expired / failed token resets itself + "Check again" button; "Please complete the security check again" never without the box; new token after every Send OTP try; 3) Remember me ticks only from the checkbox, not the text; tap area at least 44px on mobile; 4) focus style = rounded outer border in brand colour, no inner square, all inputs (already built, 1.5a); 5) mobile Chrome autofill: background and text colour stay like the field, Light and Dark, all inputs. Point 27: Super Admin > Settings > Login aur OTP > "Login method" Email / Phone / Dono, default Email; Phone mode also turns Google off; Phone only selectable when an SMS provider is set (and its Test OTP passes); backend + login screen now, Super Admin screen after Super Admin login + 2FA. Point 28: small necessary UI fixes Claude Code does itself and lists under "Chhote sudhar" in the Testing PDF; new feature / page / flow = ask the owner first | see git log

15/12/2026 | Owner rule | 1) Branches: when a chat / session ends (all merged into main) its claude/... branch is deleted from GitHub; only the branch of the work in progress exists at any time. 2) Owner progress page: OWNER-STATUS.md in the repo root (simple Hinglish, no technical words), linked at the top of README.md, with overall % + progress bar + date, 12 Parts table (% + ✅ / 🔄 / ⏳), what is running now, what is built (with test links), next 3-5 jobs, what the owner must do (or "Kuch nahi"), links to every Testing PDF; updated and committed with PROGRESS.md at the end of every phase. Written in CLAUDE.md sections 13.7 and 17; OWNER-STATUS.md created | see git log

15/12/2026 | 1.5a | Input focus style (owner rule below) built in one place: design tokens `--fieldFocusLine` / `--fieldFocusRing` + one rule in global.css on `[data-field]` (TextField, new FieldBox component, login email and code boxes); a unit test fails if any input / textarea / select in the app is built without it; E2E test (tap + Tab, phone + desktop); Phase 1.5 owner OK | see git log

15/12/2026 | Owner rule | Input field focus style (UI): on click / tap / Tab the whole rounded outer border of the field turns brand colour (--brand), like the field's own shape; no inner square, the browser default outline on the inner input is off; keyboard (Tab) users get the same highlight, focus never disappears; built once in design tokens / component library so every input everywhere gets it (email, phone +91, OTP, search, dropdown, textarea, all panels and website); every future input uses this component; Testing PDF has a focus screenshot | see git log

15/12/2026 | 1.5 | Login: locked login screen (/login, phone + web, en / hi / gu, pixel-compared with the locked file), Email OTP login (code box = locked registration code box, captcha shown only when Cloudflare needs a tap), "Remember me" per point 26, locked Terms / Privacy dialog, logged-in page /app with the locked "Log out" button; API POST /auth/login/email, GET /auth/me, POST /auth/logout, httpOnly session + device cookies (only hashes stored), Super Admin setting `security.login_session` (backend, 2FA + change log); Super Admin / staff get no session until 2FA (1.10); API, unit and E2E tests (phone + desktop, real email code via a local test mail catcher) | see git log

15/12/2026 | Owner rule | V5 point 26 (Remember me session): ticked = 7 days sliding, 7 days unused = logout; not ticked = logout when browser / app closes (max 1 day); Super Admin / staff always 30 min idle logout, Remember me no effect; the days are a Super Admin setting (Master Control > Security > "Login session", 7 / 15 / 30 or any, 2FA confirm + change log), new value from the next login / refresh; device lock (V5-23) unchanged. Built in Phase 1.5 (backend setting now; screen after Super Admin login + 2FA, like Captcha). Owner also sent a new dev PDF v5 (point 25 update + point 26) to replace docs/Aangan-Panels-aur-Functionality-v5.pdf: the file did not reach the Claude Code session then; replaced later the same day with the version that also has points 27 and 28 | see git log

15/12/2026 | 1.4 | Owner tested Phase 1.4 on staging (real email OTP via Brevo, Turnstile, 15-minute lock) and said OK; PROGRESS Part 1 lines 13, 14 done (Overall 3%) | see git log

15/12/2026 | 1.4 (fix) | Staging bug: every database request failed with 500 ("permission denied to set role aangan_app") because on PostgreSQL 16+ (Supabase) the database user could not switch to the app role; new migration gives that right; readiness check tests the real path; CI job "Database tests (Supabase-like PostgreSQL)" runs all API + database tests as a non-superuser owner. Startup check: missing settings listed by name, database role, Brevo / SMTP login and Turnstile / reCAPTCHA secret checked at start; wrong = start stops (deploy fails, old version stays), provider not reachable = warning; values never logged | see git log

15/12/2026 | Owner rule | CI runs migrations and all database tests on a Supabase-like database (roles + row-level security, non-superuser owner) as well as plain PostgreSQL; both must pass on every PR (CLAUDE.md section 15) | see git log

15/12/2026 | Owner rule | On server start check every required Environment Variable; if one is missing or wrong the deploy fails and the log shows its clear name (never the value) | see git log

15/12/2026 | 1.4 (fix) | Email provider switch built (backend): Brevo SMTP adapter (smtp-relay.brevo.com, port 2525, STARTTLS) + own domain SMTP adapter; provider chosen in platform_settings `login.email_provider` (Super Admin only, fresh 2FA, change log); captcha and email share one provider-switch helper; staging env vars now BREVO_SMTP_LOGIN / BREVO_SMTP_KEY / BREVO_FROM (render.yaml); tests | see git log

15/12/2026 | Owner rule | Email: staging sends through Brevo SMTP on port 2525 (not Gmail; Render free blocks 587 / 465). Email provider is a switch like Captcha / Payment: Super Admin > Settings > Login aur OTP > "Email provider", with 2FA confirm + change log; keys only in Environment Variables. Live (Hostinger): email from the own domain (no-reply@...) with SPF / DKIM / DMARC, steps in Part 12. Owner gets exact Brevo account + SMTP key steps | see git log

15/12/2026 | 1.4 | Messaging / OTP Service: SMTP email adapter (owner's server), SMS / WhatsApp adapter shape only, OTP email en / hi / gu; OTP rules (6 digits, 5 min, 30 s, 5 per hour, 5 wrong = 15 min lock, hashes only, one-time proof); Captcha Service (Turnstile ON, reCAPTCHA backup OFF, provider in platform_settings, Super Admin switch with 2FA + change log, fails closed); tables otp_challenges + platform_settings with row-level security; /design "Email OTP test" box; tests; Testing PDF | see git log

15/12/2026 | Owner rule | Dev PDF replaced once with the version that has point 25; from now on the PDF is the fixed base and new changes come in chat and are logged here | see git log

15/12/2026 | Owner rule | Point 25: Captcha Service adapter (Turnstile ON, Google reCAPTCHA backup OFF), Super Admin "Captcha provider" (Turnstile / reCAPTCHA / Off) with 2FA + change log, keys only in Environment Variables; Email OTP through owner's own SMTP server (SMTP adapter) | see git log

15/12/2026 | 1.3 | Design system: tokens file from the locked UI, fonts self-hosted, components (button, icon button, card, form field, table, chip / tag / badge, toast, skeleton, empty screen, pagination, back-to-top, language button + menu, theme button, option chooser, logo), language files en / hi / gu, Light / Dark / Auto, text size; `/design` page; unit + E2E tests; Testing PDF | see git log

15/12/2026 | 1.2 | Database (PostgreSQL + Prisma 7): members, devices, sessions, consents, audit log; row-level security (own rows, Super Admin, system; staff none yet), append-only consents/audit, fixed role; verified TLS; migrations on start; health/ready check; CI on plain PostgreSQL + Supabase-like check; staging live: Vercel + Render + Supabase; Testing PDF | see git log

15/12/2026 | 1.2 | CLAUDE.md section 14 (no paid plans till Part 12, green-CI merge only, Dependabot rules, new-chat rule); Dependabot: weekly single grouped PR, majors/non-LTS ignored, auto-merge after all checks green; closed Node 25 PRs #3, #4 | see git log

15/12/2026 | 1.1 | CI rules (CLAUDE.md section 13): parallel fast checks + caches, @pr E2E (Playwright, phone + desktop), nightly full E2E + Docker, docs-only skip, 1 retry + quarantine, 15 min timeouts; lockfile re-made under 7-day rule | see git log

15/12/2026 | 1.1 | Project setup: apps/api (NestJS, /api/v1, docs, health, security headers, CORS, validation, rate limit), apps/web (Next.js), Dockerfiles + compose, CI (lint, types, tests, knip, build, Docker), security scans (gitleaks, Semgrep, pnpm audit, Dependabot), supply-chain settings, Testing PDF | see git log

15/12/2026 | Planning | CLAUDE.md section 12 + sections 2, 7, 9: owner's way of working (self-check, model only when needed, link + 3-5 steps, Claude Code merges to main) | see git log

15/12/2026 | Planning | PROGRESS.md: checklists for all 12 parts from PDF v5 (with section numbers) + Part 1 (Base) plan in 12 small phases; DECISIONS.md: first technical decisions | see git log

17/12/2026 | 1.9 | Settings page (profile, theme + Auto, text size, language, devices, log out everywhere, data request, delete account), /terms + /privacy pages, agree-again screen after a policy change, account_requests table | see git log

17/12/2026 | 1.9 fixes (owner test) | Captcha token older than 4.5 min switches the buttons off again (also after a sleeping tab); Back-to-top button no longer covers the Add button; Settings in two columns on computer; Legal links as rows; logout on another device is noticed within 30 s / on coming back | see git log

17/12/2026 | Owner rule | Live sync web + Android (PWA) events; scale rules (N+1, error handler, logs); advance security rules 4-9; security audit 1. Written in CLAUDE.md section 20, DECISIONS.md, PROGRESS Part 1 lines 31-33. Done: deny-by-default route test + error-ID filter | see git log

17/12/2026 | Owner rule | Scale rules (stateless API, Redis, worker, pooling, cursor pagination, SearchService, Cloudflare cache, idempotency, speed budget in CI, load tests) in CLAUDE.md section 21 + docs/SCALE-PLAN.md | PR

17/12/2026 | Owner rule | Merge only with tools/merge-when-green.sh (all checks complete + green); added to CLAUDE.md section 18 point 6 | PR

17/12/2026 | 1.10 | Device lock (1 phone + 1 computer; customer 2), new-device email with "Aap nahi the?" lock page, authenticator 2FA (login step with QR, Settings on / off, once-only codes, lockout), first Super Admin from SUPER_ADMIN_EMAIL | PR

17/12/2026 | 1.10 fix | Render deploy stopped at the start check (database check failed once right after the deploy): the start check now tries the database 4 times, 5 s apart, and logs the reason of each failed try (no address / password) | PR

17/12/2026 | 1.11 | PWA: manifest + icons, service worker (offline page, per-version cache), silent auto-update (waits while typing), minimum version check (APP_MIN_BUILD / APP_BLOCKED_VERSIONS), 404 / error (Error ID) / offline pages in en / hi / gu | PR #57

17/12/2026 | Owner rule | Install app button (Settings) approved; authenticator screen: "Back to website" removed, back to login after 10 minutes. Written in DECISIONS.md | see git log

18/12/2026 | Owner rule | Own email template per job (login / registration / delete / new device) with colour + code box; phone Home greeting card (locked UI); install strip on public pages; no install button inside the installed app. Written in DECISIONS.md | PR

18/12/2026 | Owner rule | Install strip: "Later" = back after exactly 4 minutes; no header icon; footer link comes with the public website (Part 4). Written in DECISIONS.md | PR

18/12/2026 | Owner rule | Email change approved (old email code + new email code, alert to old email, audit log): Phase 1.11e. Phone change added by owner (not in PDF): request + Super Admin / Support approval + once in 90 days, built with Parts 2 and 9. Written in DECISIONS.md | PR

18/12/2026 | 1.11e | Email change in Settings: code to the current email, then the new email + its code; the old email gets "Your email was changed. Not you? Lock"; audit entry (old address encrypted); Google link cleared; one-line messages in en / hi / gu; API, unit and E2E tests | PR

22/12/2026 | 2.1 | Super Admin: Members list (search, role + status filter), member page, suspend / block / open again (reason + fresh 2FA), approval queue with the reason, live refresh; API, unit and E2E tests; part 2 split in 7 phases | PR #76

22/12/2026 | 2.1 fix | Offline page: opens the wanted page by itself once the site really answers (checks every 3 s); before, an early "online" event could leave it on "No internet" until "Try again" | PR #77

23/12/2026 | 2.2 | Super Admin member tools: bulk reject / suspend / block, log out one or all devices, reset two-step login, give back / free an old email, close a duplicate account; 10 backup codes, "New backup codes", "Change phone"; API, unit and E2E tests | PR #97
