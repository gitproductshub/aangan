# Aangan: kya ban gaya, kya baaki hai

Aakhri update: 01/01/2027. Har phase ke baad yeh list badalti hai.

## Yeh list kaise padhein

- **Kaam** = ek feature. Har panel ke saamne likha hai: kul kitne kaam, kitne ban gaye, kitne baaki.
- **Ban gaya** = bana, meri jaanch pass, aur aapne khud test karke OK kiya.
- **Bana, aapka test baaki** = ban gaya aur meri jaanch pass, par aapne abhi test nahi kiya. Aapke OK tak ginti "baaki" me hai.
- **Aadha bana** = kuch hissa chal raha hai, par poora nahi. Isliye ginti "baaki" me hai.
- Koi screen kaise chalti hai, yeh doosri file me hai: Aangan-Kaise-Chalta-Hai.pdf.

## Ek nazar me

| Panel / hissa | Kul kaam | Ban gaye | Baaki |
|---|---|---|---|
| 1. Base: login, registration, settings | 36 | 28 | 8 |
| 2. Super Admin (shuru ka hissa) | 29 | 26 | 3 |
| 3. Customer panel | 41 | 36 | 5 |
| 4. Public website | 24 | 23 | 1 |
| 5. Broker panel | 34 | 33 | 1 |
| 6. Builder panel | 23 | 21 | 2 |
| 7. Developer panel | 18 | 17 | 1 |
| 8. Vendor panel | 19 | 17 | 2 |
| 9. Support / Staff panel | 30 | 30 | 0 |
| 10. Super Admin (baaki hissa) + notifications | 36 | 34 | 2 |
| 11. Payment | 14 | 0 | 14 |
| 12. Launch ki taiyari | 17 | 0 | 17 |

## Banne ka order

- Panel isi number se bante hain: 1, 2, 3 ... 12.
- **Abhi:** Super Admin (shuru ka hissa). "Aangan control" ka naya design computer par ban gaya (aapne OK kiya, 24/12/2026);
  phone par bhi aapki photo jaisa ban gaya (aapne OK kiya, 24/12/2026). Dashboard bhi poora (aapne OK kiya, 24/12/2026).
  Back par sawaal aur "Reset to default" bhi (aapne OK kiya, 24/12/2026).
  Dashboard me My notes, calendar aur From - To bhi (aapne OK kiya, 25/12/2026).
  Customer panel 3.1 se 3.5a bhi (aapne OK kiya, 25/12/2026). 2.9 aur 3.5b se 3.10a bhi (aapne OK kiya, 25/12/2026). Public website (4.1 se 4.6) aur aapke 3 badlav (4.7) bhi (aapne OK kiya, 26/12/2026). Broker panel (5.1 se 5.9) bhi (aapne OK kiya, 26/12/2026). Builder panel (6.1 se 6.9) bhi (aapne OK kiya, 27/12/2026). Developer panel (7.1 se 7.9) bhi (aapne OK kiya, 27/12/2026). Phase 7.10 (project ya jameen broker ko) aur 7.11 (aapke badlav) bhi (aapne OK kiya, 28/12/2026). Vendor panel (8.1 se 8.9) bhi (aapne OK kiya, 29/12/2026). Support / Staff panel (9.1 se 9.11) bhi (aapne OK kiya, 30/12/2026). Super Admin ka baaki hissa aur notification (10.1 se 10.14) bhi (aapne OK kiya, 31/12/2026). **Agla:** Part 11 Payment, 10 phase me.
- Customer panel 10 phase me banega: 3.1 shuruaat, 3.2 property daalna, 3.3 photo / map, 3.4 approve se Live, 3.5 kiraya / Kisan /
  Industry, 3.5a aapke badlav, 3.5b map, 3.6 dhoondhna, 3.7 sampark, 3.8 madad, 3.9 broker aur samjhaute, 3.10 dashboard.
- Super Admin ka andar ka order neeche likha hai. Baaki panel ka andar ka order us panel ke shuru hone par tay hoga;
  har panel ka dashboard sabse aakhir me banta hai.

---

## 1. Base: login, registration, settings (sab panel ke liye)

**Kul 36 kaam: 28 ban gaye, 8 baaki**

### Ban gaya (28)

1. Project ka dhaancha: website, server, database
2. Server ke raaste ek tay tareeke se, unki apne aap banne wali list ke saath
3. Code ki suraksha: jaanch pass hue bina kuch nahi judta
4. Bekaar code ki apne aap jaanch
5. Design ke rang, font aur size ek hi jagah
6. Button, card, form, list jaise tayyar hisse
7. 3 bhasha: English, Hindi, Gujarati
8. Light / Dark theme
9. Text chhota-bada karna
10. Email par code bhejna (SMS ka sirf dhaancha)
11. Code ke niyam: 6 ank, 5 minute, galat code par rok
12. Login: Google ya email code
13. Remember me: 7 din; Super Admin / Staff 30 minute kuch na karein to lock screen (2.9 se)
14. Login ka tareeka chunne ka niyam: Email / Phone / Dono (abhi Email)
15. Registration, 2 step me
16. Ek account = ek role
17. Terms / Privacy ki sahmati ka record
18. Ek phone number = ek account
19. Ek insaan = ek free demo
20. Har member ko sirf apna data dikhe
21. 2FA (authenticator code)
22. Device lock: business role 1 phone + 1 computer, customer 2 device
23. Account ke haal ki screen: demo ke din, Pending, Block, demo khatam
24. Har role ka panel: menu, neeche ke button, logout
25. Settings aur Manage account: profile, devices, email badalna, account delete
26. Phone par app ki tarah install, aur naya version apne aap
27. Error, "page nahi mila" aur "internet nahi" ki screen; galti ki khabar apne aap mujhe
28. Pehli suraksha jaanch

### Baaki (8)

1. Terms / Privacy me company ka naam, address, contact. **Aadha bana:** page chal rahe hain, jaankari aapse chahiye
2. Captcha (robot rokna). **Aadha bana:** login aur registration par laga hai; inquiry form par lagna baaki
3. Asli (live) server. **Aadha bana:** test wala chal raha hai; live Launch me
4. App band kiye bina naya version lagana. **Aadha bana:** test par chalta hai; live Launch me
5. Badlav turant har device par. **Aadha bana:** logout aur lock ka bana; naye lead, listing, samjhauta ka baaki
6. Suraksha ke niyam. **Aadha bana:** har naye panel ke saath judte jaayenge
7. Zyada users par bhi tez chalna. **Aadha bana:** har naye panel ke saath, badi jaanch Launch me
8. Website aur server ka kaam alag rakhna. Yeh niyam har naye panel par lagta hai, isliye khula hai

## 2. Super Admin (shuru ka hissa)

**Kul 29 kaam: 26 ban gaye, 3 baaki**

### Ban gaya (26)

1. Member ka email verify hai ya nahi, yeh dikhna
2. Member ko Suspend / Block / Open again
3. Shak wale naye account par laal nishaan aur kaaran; faisla aapka
4. Purana email free karna
5. 2FA wapas paana: backup codes, aur member ka 2FA reset
6. Har list me page number aur 10 / 20 / 50 / 100 records
7. Terms / Privacy khud badalna: 3 bhasha, preview, purane version
8. Terms / Privacy: sirf English likho ya teeno khud likho; publish par sabse dobara poochna ya chhota sudhar
9. Demo ON / OFF poore Aangan ke liye, aur demo ke din
10. Role ke hisaab se alag din; ek member ke din badhana, kam karna, band karna
11. Demo invite link / code (link par sirf chuna hua role)
12. Demo OFF ho to naya member approval ke liye ruke
13. Role ke hisaab se 2FA ON / OFF aur device limit; doosra Super Admin jodna
14. "Kisne kya badla" ka page
15. Staff ke role (Manager, Support, Finance...) aur staff ki list; member ka phone badalne ki approval
16. Category, shehar, vistar khud jodna / hataana
17. RERA badge: member number daale, aap jaanch kar do
18. Search: naam, phone, listing, kuch bhi
19. Nayi listing Approve / Reject
20. Kai member ya listing ek saath Approve / Reject / Block
21. Member ko har device se logout, duplicate account band, listing ka owner badalna
22. Members ki list, role aur Customer ke prakaar (Buyer, Seller, Rent, Farmer, Industry) ke saath
23. 30 minute baad logout ki jagah lock screen, sirf authenticator code se khule
24. "Switch panel": ek login se har role ka panel test karna, test khate aur test property ke saath
25. "Aaj kya karna hai" card: naye account, listing, RERA, phone badalna, demo, ticket, complaint
26. Naya role khud banana aur uski permission, asar staff panel me

### Baaki, isi order me (3)

### Phase 2.7: Dashboard (is hisse ka aakhri)

1. Dashboard. **Aadha bana (aapne OK kiya):** members, demo, shehar, naye members, kisne kya badla. My notes, calendar, From - To, listing ka card;
   lead aur income Super Admin ke baaki hisse me

### Bane hue, bas ek tukda baaki

2. Demo kab shuru ho, kitna access mile, khatam par kya ho. **Aadha bana:** kab shuru aur khatam par kya, yeh bana; kam access wala hissa aapse sawaal
3. Demo Manager: kiska chalu, kiska khatam hone wala, kitne paid bane. **Aadha bana:** paid ki ginti payment ke saath

Super Admin ka baaki bada hissa aage **number 10** par hai.

## 3. Customer panel

**Kul 41 kaam: 36 ban gaye, 5 baaki.** Login, menu aur Settings Base me ban chuke hain.

### Shuruaat

1. Upar BUY / SELL / RENT ka switch. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
2. Pehli baar ki madad: aap kaun ho, shehar, phone. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)

### Property daalna

3. Step by step property daalna, adhoora apne aap save. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
4. Photo / video, map par jagah, price; map me search, map company ka switch. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
5. Photo ka order, cover photo, logo ka nishaan. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
6. File ke niyam: sahi prakaar, size, virus jaanch. **Aadha bana:** prakaar, size, private link bana (25/12/2026, aapne OK kiya); virus jaanch apne server par (Part 12)
7. Indian naap: vigha, guntha, sq ft; BHK, floor, lift, parking. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
8. Carpet / built-up, disha, vastu, possession, najdik ke school. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
9. Description me phone number ya link par rok. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
10. Listing 60 din chale, phir renew ka reminder. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
11. Har 15 din "abhi bhi available hai?" ka sawaal. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
12. Sold / Rented ka nishaan, 30 din ka "Sold" page. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
13. Free listing ki limit, phir plan. **Aadha bana:** 3 free ki limit bani (25/12/2026, aapne OK kiya); plan payment ke saath
14. Bechne wala khud price aur status rakhe. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)

### Kharidna aur kiraye par lena

15. Kharidna: ghar, flat, dukan, office, jameen, plot, godown. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
16. Search: budget, shehar, vistar. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
17. Kiraye ki search: furnished, family / bachelor. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
18. Photo, video, location dekhna. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
19. Call / WhatsApp: login ke baad hi number khule. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
20. Site visit booking. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
21. Favorites aur pehle dekhi hui. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
22. Apni zaroorat post karna. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
23. Loan ki jaankari. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
24. Fake listing ki shikayat; rating aur review. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)

### Bechna aur kiraye par dena

25. Kharidar / kirayedar ki poochhtaachh dekhna. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
26. Khud becho: lead seedha malik ko. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
27. "Broker se becho / kiraye do". **Aadha bana:** bana (aapne OK kiya, 25/12/2026); broker ka area bhi bana (aapne OK kiya, 26/12/2026); Featured broker bhi bana, aapka test baaki (11.9)
28. Malik aur broker ka samjhauta. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
29. Kiraya, deposit, kise dena hai. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
30. Rent agreement aur police verification ki madad. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
31. Broker ke through rent deal. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)

### Kisan aur Industry

32. Kisan Mode: kheti jameen, survey number, 7/12, paani; bechna aur kharidna. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
33. Industry: factory, godown, bijli load, zone. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)

### Baaki

34. "Mere liye listing daalo" (broker ya parivaar). ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
35. Mere samjhaute. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
36. Referral points. **Aadha bana:** point ki ginti bani (aapne OK kiya, 25/12/2026); inaam Part 11 me
37. Profile, plan upgrade, Help. **Aadha bana:** bana (aapne OK kiya, 25/12/2026); plan kharidna Part 11 me
38. Internet na ho to bhi pehle dekhi hui property; "Meri najdik". ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
39. Roz ki limit: listing aur inquiry. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
40. Delete se pehle poochna, aur Undo. ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)
41. Dashboard (aakhri). ✅ **Ban gaya** (aapne OK kiya, 25/12/2026)

Baad me, abhi nahi: saved search alert, property ki tulna, app ke andar chat.

## 4. Public website

**Kul 24 kaam: 23 ban gaye, 1 baaki.** Bacha hua doosre shehar ke saath banega.

1. Home: bade photo wale button. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
2. Home: Aangan kyun, 3 kaaran. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
3. Home: banner, event, featured listing. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026)
4. Bada search box aur filter. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
5. Search: budget, shehar, vistar, pincode, taluka, gaam **Aadha bana** (4.2): pincode sirf tab mile jab malik ne pate me likha ho; rajya, jilla, taluka doosre shehar ke saath
6. List aur map me dekhna, sort. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
7. Sirf approved aur chalu listing dikhe. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
8. Property ka page: photo, video, map, Call, WhatsApp, share. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
9. Property page par "Aangan zimmedar nahi" line. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
10. Phone number login ke baad hi. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
11. Biki property par 30 din "Sold" ka nishaan. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
12. Purani chhodi hui listing search me neeche. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
13. Builder ke project ka page. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
14. Land / Township listing. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
15. Builder, Broker, Vendor ka public profile. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
16. Vendor ki list: category + shehar. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
17. Event / Expo ki list. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026)
18. "Kaise kaam karta hai" page. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
19. About aur Contact. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
20. Privacy, Terms, Cookie ki ijazat. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
21. "Page nahi mila" aur "internet nahi" page. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
22. Poori website me search, favorites. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
23. Data chori par rok: number dekhne ki din ki limit. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
24. Speed: pehli baar 1-2 second. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

## 5. Broker panel

**Kul 34 kaam: 33 ban gaye, 1 baaki**

Banne ka order, 9 phase: 5.1 profile, 5.2 property daalna, 5.3 grahak aur lead, 5.4 deal aur commission, 5.5 private diary, 5.6 broker se
broker, 5.7 Broker Network, 5.8 grahak ka hak aur referral, 5.9 reports aur dashboard.

### Profile aur listing

1. Broker ka profile. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
2. Property daalna. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
3. Kharid, vechan, rent ki deal. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

### Lead aur deal

4. Customer lead aur follow-up reminder. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
5. Malik se sampark. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
6. Site visit booking. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
7. Deal kis stage me hai. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
8. Inquiry ka status, notes, ready jawab. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

### Commission

9. Commission ka hisaab (sirf record). ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
10. Brokerage calculator. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
11. Referral. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
12. Rent deal ki brokerage. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

### Mera Private Data (sirf broker ko dikhe)

13. Private contacts. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
14. Private property. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
15. Private notes aur reminder. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
16. Private files. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
17. Ek click me private se public ya broker network. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
18. Contacts import aur apna data Excel me. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
19. Private data ki suraksha: Support ya doosre broker ko kabhi nahi. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

### Samjhauta (Agreement)

20. Samjhauta banana aur bhejna. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
21. Saamne wala dekhe: Sweekaar / Badlaav maango / Asweekaar. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
22. Samjhaute ke haal: ruka, chaalu, khatam, wapas. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
23. Record jo badla nahi ja sakta, aur PDF copy. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
24. Dono taraf haan ke baad hi jaankari khule. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
25. Mere samjhaute. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

### Broker Network

26. Doosre broker ko property dena. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
27. Network me property: shartein aur approval. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
28. Grahak ki zaroorat doosre broker ko bhejna. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
29. Grahak register: pehle jisne kiya uska. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
30. Malik ka number aage na jaaye. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
31. WhatsApp share link. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
32. Demo me network ki sirf jhalak. ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)
33. Reports aur plan. **Aadha bana:** bana (aapne OK kiya, 26/12/2026); plan kharidna Part 11 me
34. Dashboard (aakhri). ✅ **Ban gaya** (aapne OK kiya, 26/12/2026)

Baad me, abhi nahi: Excel se kai property ek saath daalna.

## 6. Builder panel

**Kul 23 kaam: 21 ban gaye, 2 baaki**

Banne ka order, 9 phase: 6.1 company ki profile, 6.2 project banana, 6.3 units, daam aur website, 6.4 team, 6.5 grahak aur sales, 6.6 builder
se broker, 6.7 sab brokers ko project, 6.8 vendor aur promotion, 6.9 report aur dashboard.

1. Company profile, logo, banner. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
2. RERA number aur Verified badge. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
3. Team: Owner, Manager, Sales. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
4. Plan aur bill. **Aadha bana:** page bana (aapne OK kiya, 27/12/2026); plan kharidna Part 11 me
5. Project banana aur badalna. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
6. Flat, bungalow, dukan, office ki listing. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
7. Brochure PDF. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
8. Project ki photo aur video. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
9. Floor plan aur 3D design. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
10. Units: Available / Booked / Sold. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
11. Price aur payment plan (sirf jaankari). ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
12. Broker ke saath samjhauta. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
13. Project sab broker ko bhejna. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
14. Kis broker ne kitni lead / deal di. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
15. WhatsApp share link. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
16. Customer ki inquiry. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
17. Lead salesperson ko dena. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
18. Site visit aur calendar. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
19. Project ka promotion. **Aadha bana:** link bhejna 6.8 me bana; paid jagah bhi bani, aapka test baaki (11.9)
20. Sales report. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
21. Vendor ke saath samjhauta. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
22. Demo me broker ki sirf jhalak. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
23. Dashboard (aakhri). ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)

## 7. Developer panel

**Kul 18 kaam: 17 ban gaye, 1 baaki**

Banne ka order, 9 phase: 7.1 company, 7.2 land bank, 7.3 project aur master plan, 7.4 plot ka naksha aur website, 7.5 progress aur paise ka
hisaab, 7.6 document locker, 7.7 investor aur partnership, 7.8 jameen kharid / vechan aur samjhaute, 7.9 report aur dashboard. Phir 7.10: project ya
jameen broker ko.

1. Company profile, RERA badge. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
2. Land bank: jameen ki details. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
3. Survey number aur area. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
4. NA / TP / RERA jaankari. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
5. Permission ka status. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
6. Township, plotting, commercial project. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
7. Master plan. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
8. Plot ka map: kaunsa khaali, kaunsa bika. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
9. Project kitna aage badha. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
10. Project ka paisa ek nazar me. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
11. Investor ki inquiry aur project PDF. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
12. Jameen malik ke saath partnership ki inquiry. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
13. Jameen kharid / vechan. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
14. Document locker: 7/12, NA order. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
15. Reports aur plan. **Aadha bana:** reports aur plan ka page bana (aapne OK kiya, 27/12/2026); plan kharidna Part 11 me
16. Mere samjhaute. ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
17. Dashboard (aakhri). ✅ **Ban gaya** (aapne OK kiya, 27/12/2026)
18. Apna project ya jameen broker ko samjhaute se dena. **Ban gaya**, aapne OK kiya (Phase 7.10, 28/12/2026)

## 8. Vendor panel

**Kul 19 kaam: 17 ban gaye, 2 baaki**

Banne ka order, 8 phase: 8.1 dukan ka profile aur website par vendors, 8.2 rate list aur purana kaam, 8.3 poochhtaachh, Call / WhatsApp aur map,
8.4 rating aur Verified, 8.5 builder ka kaam aur samjhaute, 8.6 najdiki service aur Home Setup Package, 8.7 free din aur plan, 8.8 dashboard. Phir 8.9: broker, builder
aur developer bhi dukaan se poochhein.

1. Categories (architect, interior, electric, painter, furniture...). ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
2. Dukan ka profile: naam, photo, address, samay. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
3. Category aur kaam ka area. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
4. Product / service ki photo aur rate. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
5. Pehle ke kaam ki photo / video. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
6. Customer ki inquiry. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
7. Call aur WhatsApp button. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
8. Google Maps par jagah. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
9. Rating aur review. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
10. Verified badge. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
11. Paid aur featured listing. **Bana, aapka test baaki** (11.9)
12. Plan aur bill **Aadha bana:** page aur free din ke niyam bane (aapne OK kiya, 29/12/2026); plan kharidna Part 11
13. Property ke saath "aapki najdiki service". ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
14. Home Setup Package. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
15. Builder ki request: haan / na. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
16. Demo ke niyam. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
17. Mere samjhaute. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
18. Dashboard (aakhri). ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)
19. Broker, builder, developer bhi dukaan se seedha poochh sakein. ✅ **Ban gaya** (aapne OK kiya, 29/12/2026)

## 9. Support / Staff panel

**Kul 30 kaam: 30 ban gaye, 0 baaki**

Banne ka order, 11 phase: 9.1 staff ke role aur unke menu, 9.2 member ki "Problem batao" aur tickets, 9.3 staff ka inbox, 9.4 ticket ki history aur rating,
9.5 member search aur detail, 9.6 login me madad, demo aur suspend, 9.7 listing approve aur sudhaar, 9.8 fake ki jaanch aur badge, 9.9 complaint aur follow-up,
9.10 help ke lekh aur reports, 9.11 dashboard.

### Member ke liye madad (har panel me)

1. Har screen par "Madad": sawaal-jawab aur chhota video. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
2. "Problem batao": likho aur screenshot bhejo. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
3. Error screen se ek tap me Support ko. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
4. Mere tickets, WhatsApp / Call, rating. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)

### Staff ka panel

5. Dashboard: "Aaj kya karna hai" (aakhri). ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
6. Ek inbox: message, WhatsApp, call, email. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
7. Ticket ki category, zaroori kitna, kisko diya, status. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
8. Ticket me member ki jaankari apne aap. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
9. Ready jawab 3 bhasha me, andar ke notes. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
10. Ticket ki history, search, dobara kholna. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
11. Solve hone par khabar aur rating; upar bhejna. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
12. Member search. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
13. Member ki details (zyadatar sirf dekhna). ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
14. Login me madad. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
15. Pending ko chalu, demo badhana, suspend. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
16. Member ki screen dekhna (sirf dekhna). ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
17. Member ke notes aur call ka nateeja. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
18. Listing Approve / Reject. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
19. Member ke kehne par listing sudhaarna. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
20. Sold, renew, hide. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
21. Fake / duplicate listing ki jaanch. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
22. Featured ki request aage bhejna. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
23. RERA, vendor badge aur document ki jaanch. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
24. Complaint sambhalna. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
25. Members ko follow-up. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
26. Help ke lekh aur video badalna. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
27. Reports. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
28. Staff ke alag role ke menu. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
29. Staff kya nahi kar sakta: Broker ka private data kabhi nahi. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)
30. Staff ke har kaam ka record. ✅ **Ban gaya** (aapne OK kiya, 30/12/2026)

Baad me, abhi nahi: app ke andar chat.

## 10. Super Admin (baaki hissa) + notifications

**Kul 36 kaam: 34 ban gaye, 2 baaki**

Banne ka order, 14 phase: 10.1 phone par notification, 10.2 saari khabrein jodna, 10.3 login ki settings, 10.4 nigrani aur alert, 10.5 feature ON / OFF,
10.6 tay samay, purani setting wapas aur emergency, 10.7 member par poora control, 10.8 broker data ka switch aur samjhaute ki settings, 10.9 Aangan ki apni property,
10.10 review ki jaanch, galat shabd, support ki settings, 10.11 website aur app ke shabd, 10.12 naam, logo, rang, 10.13 events, Featured aur ads, 10.14 Excel / PDF aur dashboard.

### Listing, complaint, website

1. Fake / duplicate listing pakadna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.10)
2. Complaint sambhalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.10)
3. Galat shabd ki list, review ki jaanch (iske saath customer apne shabd bhi likh sakega), support tickets. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.10)
4. Featured listing aur ads. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.13); paisa Part 11 me
5. Banner aur seminar ke event. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (banner 7.11, seminar 10.13)
6. Event / Expo. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.13)
7. Home page aur website badalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.11)
8. App ke shabd 3 bhasha me badalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.11)
9. Notification, email, WhatsApp ke message badalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.11)
10. Data Excel / PDF me nikaalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.14)
11. Naam, logo, rang, contact badalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.12)

### Master Control

12. Koi bhi feature ya poora panel ON / OFF. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.5; sirf kuch din ke liye bhi, 10.6)
13. Kiske liye ON: sab, role, plan ya ek member. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.5; asli plan Part 11 me judenge)
14. Tay samay par badlav, aur purani setting wapas. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.6)
15. Emergency: app thodi der band, naye signup band. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.6)
16. Member ki screen dekhna; delete hua 30 din me wapas laana. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.7)
17. Super Admin khud naya member jode. Tareeke par aapki haan (30/12/2026). ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.7)
18. Khatarnak kaam par wajah aur 2FA. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.6)
19. Broker ka private data dekhne ka switch (shuru se OFF). ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.8)
20. Samjhaute ka record aur settings. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.8)
21. Aangan ki apni property. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.9)
22. Support ki settings. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.10)
23. Limit ki settings aur blocked IP. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.4)
24. Server ka istemaal kitna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.4)
25. Account delete ki requests. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.7)

### Login ki settings

26. Phone OTP ON / OFF. **Aadha bana (aapne OK kiya):** switch bana, par band hai jab tak SMS ki company na jude (10.3)
27. Captcha ki company chunna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.3)
28. Email ki company chunna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.3)
29. Remember me ke din badalna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.3)
30. Translation ki company chunna. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.3)

### Notifications

31. Phone par notification, app band ho tab bhi. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.1)
32. Kis baat par notification: listing, lead, demo, plan, ticket. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.2)
33. Purani notification ki list, aur member ki pasand. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.1)
34. Har notification ON / OFF. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.2)
35. Shak wali baat par aapko turant alert. ✅ **Ban gaya** (aapne OK kiya, 31/12/2026) (10.4)
36. Dashboard ke baaki card: lead, income, plan, complaint, ticket (aakhri). **Aadha bana (aapne OK kiya):** income aur plan ke card Part 11 me

## 11. Payment

**Kul 14 kaam: 0 ban gaye, 14 baaki**

Banne ka order, 10 phase: 11.1 plan, daam aur ginti, 11.2 kis plan me kaunsi suvidha, 11.3 payment ki settings, 11.4 member ka UPI payment,
11.5 "Payment mila / Nahi mila", 11.6 Razorpay aur Cashfree, 11.7 bill aur payment ki list, 11.8 demo aur plan khatam, upgrade, 11.9 paid jagah (Featured, banner,
event), 11.10 points ka inaam, income ke card aur poori jaanch.

1. Plan aur unki limit. **Bana, aapka test baaki:** 11.1 plan, daam, din aur ginti; 11.2 kis plan me kaunsi suvidha
2. Teen tareeke: UPI QR, Razorpay, Cashfree. **Bana, aapka test baaki** (11.3, 11.4, 11.6; company aapke keys ke baad khulegi)
3. Super Admin ki payment settings. **Bana, aapka test baaki** (11.3, 11.6)
4. Payment ki keys surakshit. **Bana, aapka test baaki** (11.3)
5. Har payment ka ek jaisa record. **Bana, aapka test baaki** (11.4)
6. UPI QR se payment. **Bana, aapka test baaki** (11.4)
7. Member UTR number daale, plan 24 ghante ke liye chalu. **Bana, aapka test baaki** (11.4)
8. Aap "Payment mila" / "Nahi mila" dabao. **Bana, aapka test baaki** (11.5, 11.7)
9. Ek UTR ek hi baar; ruke payment ka reminder. **Bana, aapka test baaki** (11.5)
10. Online payment ki suraksha. **Bana, aapka test baaki** (11.6)
11. Bill aur payment ki list. **Bana, aapka test baaki** (11.7)
12. Demo khatam: login, phir plan aur payment ki screen. **Bana, aapka test baaki** (11.8)
13. Paisa sirf Aangan ki apni service ka. **Bana, aapka test baaki** (11.9)
14. Plan khatam aur upgrade, har panel me. **Bana, aapka test baaki** (11.8)

## 12. Launch ki taiyari

**Kul 17 kaam: 0 ban gaye, 17 baaki**

1. Apna server (Hostinger, Mumbai). **Aadha bana:** test wala Aangan server par chal raha hai (aapne OK kiya, 28/12/2026); launch wala apna server, backup ke saath, baad me
2. Cloudflare aage: hamle se bachav aur speed
3. Server ki suraksha
4. Roz backup, aur har mahine wapas laane ka test
5. Zyada users ke liye speed ka intezaam
6. Bhaari load ka test
7. Suraksha ki poori jaanch
8. Test aur live ki keys alag
9. Super Admin panel ka alag address
10. Aapke sab accounts par 2FA
11. Domain lock, aur email apne domain se
12. Hack hone par kya karna hai, uska plan
13. "Security problem batao" page
14. Staff jaaye to access turant band
15. Data kanoon (DPDP); Terms / Privacy vakeel se final
16. Aakhri jaanch aur live
17. Apna email server, "Test email bhejo" button ke saath
