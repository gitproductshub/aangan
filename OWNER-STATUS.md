# Aangan: kaam kahan tak pahuncha

**Overall: 3% complete**

`█░░░░░░░░░░░░░░░░░░░` 3%

Aakhri update: 15 December 2026

## 12 Parts

| # | Part | % | Status |
|---|------|---|--------|
| 1 | Base: login, design, bhasha | 35% | 🔄 chal raha |
| 2 | Super Admin (shuru ka) | 0% | ⏳ baaki |
| 3 | Customer panel | 0% | ⏳ baaki |
| 4 | Public website | 0% | ⏳ baaki |
| 5 | Broker panel | 0% | ⏳ baaki |
| 6 | Builder panel | 0% | ⏳ baaki |
| 7 | Developer panel | 0% | ⏳ baaki |
| 8 | Vendor panel | 0% | ⏳ baaki |
| 9 | Support / Staff panel | 0% | ⏳ baaki |
| 10 | Super Admin (baaki) + notifications | 0% | ⏳ baaki |
| 11 | Payment | 0% | ⏳ baaki |
| 12 | Launch ki taiyari (suraksha, speed, apna server) | 0% | ⏳ baaki |

## Abhi kya chal raha hai
Input field ka naya focus style (tap karne par gol border brand rang me) ban gaya hai, aapke test ka intezaar hai.
Uske baad: Google se login.

## Kya ban chuka hai
- ✅ Project ka dhaancha, test website aur server, apne aap chalne wale tests. Test: https://aangan-api-staging.onrender.com/api/v1/health/ready
- ✅ Database (Supabase) + har member ka data sirf usi ko dikhe, iska suraksha niyam.
- ✅ Design system: rang, font, button, card, form wagairah; 3 bhasha (English, Hindi, Gujarati); Light / Dark; text chhota-bada. Test: https://aangan-snowy.vercel.app/design
- ✅ Email par 6 ank ka code (OTP), galat code ki ginti aur 15 minute rok; robot se bachav (captcha). Test: https://aangan-snowy.vercel.app/design
- ✅ Login screen (locked design jaisi) + email code se login + "Remember me" (7 din) + Log out. Test: https://aangan-snowy.vercel.app/login
- 🔄 Input field focus style: tap / Tab par poore gol field ka border brand rang me, andar chaukor nahi (aapka test baaki). Test: https://aangan-snowy.vercel.app/login

## Aage kya banega
1. Google se login
2. Registration (2 step, locked design) + sahmati ka record + phone +91
3. Har role ka dashboard (locked design) + demo / pending / block screens
4. Settings (profile, bhasha, theme, devices, account delete) + Terms / Privacy page
5. Device lock + 2FA (Super Admin aur staff ke liye) + aapka Super Admin account

## Aapko kya karna hai
1. Focus style test karke "OK" likho (link: https://aangan-snowy.vercel.app/login , email field par tap karo).
2. Naya dev PDF (point 25 update + point 26) GitHub par upload karo: repo kholo > `docs` folder > "Add file" > "Upload files" >
   PDF ka naam `Aangan-Panels-aur-Functionality-v5.pdf` rakh kar daalo > "Commit changes".

## Testing PDF
- [Phase 1.1: Project ka dhaancha](testing/Testing-Guide-2026-12-15-phase-1.1.pdf)
- [Phase 1.2: Database + test link](testing/Testing-Guide-2026-12-15-phase-1.2.pdf)
- [Phase 1.3: Design system](testing/Testing-Guide-2026-12-15-phase-1.3.pdf)
- [Phase 1.4: Email OTP + captcha](testing/Testing-Guide-2026-12-15-phase-1.4.pdf)
- [Phase 1.5: Login + Remember me](testing/Testing-Guide-2026-12-15-phase-1.5.pdf)
- [Phase 1.5a: Input focus style](testing/Testing-Guide-2026-12-15-phase-1.5a-focus.pdf)
