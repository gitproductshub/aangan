# SCALE-PLAN: users badhne par kya karna hai

Simple Hinglish. Lakshya: users badhein to **sirf server jode jaayen, code dobara na likhna pade.**
Kharcha andaazan hai (Hostinger / Indian VPS, Dec 2026 ke daam). Asli daam us waqt ka rate dekh kar likhenge.
Is file ko owner ka naya rule (CLAUDE.md section 21) aur V5-10 (background queue) ke saath padhein.

## 1. Seedhi baat: 5 setup
"Users" = registered members. "Ek saath" (concurrent) users aam taur par 3-5% hote hain.

| Users | Setup | Andaazan kharcha / mahina |
|---|---|---|
| **1,000** (abhi, staging) | Hostinger KVM 2 par sab (Docker), 28/12/2026 se | plan ka daam |
| **50,000** (Part 12, Hostinger) | 1 VPS (KVM 2) par sab: web, API, worker, Redis, PgBouncer, PostgreSQL (Docker). Cloudflare free (cache + CDN). Roz ka off-site backup | Rs 1,500 - 3,000 |
| **5 lakh** | 2-3 app server + 1 load balancer; worker alag server; **alag Database server** + 1 read replica; Redis alag; Cloudflare Pro | Rs 25,000 - 50,000 |
| **50 lakh** | 6-10 app server (auto-add), 2-3 worker, DB bada + 2 read replica, bade tables partition, **search engine alag** (Meilisearch / OpenSearch), CDN par images | Rs 1.5 - 3 lakh |
| **1 crore** | 15+ app server, DB cluster (primary + 3-4 replica, failover), search cluster, Redis cluster, 2 jagah (region) ka backup, 24x7 monitoring | Rs 4 - 8 lakh |

Har step me **code wahi rehta hai**. Badalta sirf yeh hai: kitne server, aur `.env` me kaun sa address (DB, replica, Redis, search).

## 2. Kab badalna hai (alarm)
Monitoring (Sentry + server graph) ye alarm bhejega. **Koi bhi ek 15 minute lagataar** raha to agla step:
- App server CPU > 70%
- API response time p95 > 500 ms (health / simple screens), > 1 s (search)
- Database CPU > 60%, ya connections 80% bhar gaye, ya replica lag > 5 second
- RAM > 80%, disk > 70%
- Queue me kaam 5 minute se zyada pending
- Cloudflare cache hit < 80% (public pages)
Pehla kadam hamesha sasta: pehle cache / index / query theek karo, phir server jodo.

## 3. Code ke rule (har Part me lagu, CLAUDE.md section 21)
1. **API stateless**: server ki memory me kuch zaroori nahi rakhna. Session, rate limit counter, cache = Redis (ya DB). Koi bhi request kisi bhi server par jaye, jawab same.
2. **Worker alag**: email, notification, image process, report, expiry jobs queue me jaate hain. Worker wahi code, alag process / alag server par.
3. **Database**: PgBouncer (connection pooling), har list par **cursor pagination** (offset nahi), har query ke liye index, `read` wali bhari queries replica par. Bade tables (leads, logs, notifications, audit) mahine ke hisaab se **partition** (plan: Part 12 ke baad, jab 1 crore rows ke paas pahunche, ya table 50 GB).
4. **Search ek alag service ke peeche**: panel sirf `SearchService` ko bulate hain. Abhi andar PostgreSQL (full-text + PostGIS map). Baad me Meilisearch / OpenSearch lagana = sirf naya adapter, panel code nahi badlega.
5. **Public pages Cloudflare par cache** (ISR: page ek baar banta hai, phir cache se). Images S3-compatible storage + Cloudflare CDN, WebP / AVIF, sahi size.
6. **Turant dikhna**: user save kare to screen par usi pal dikhe (optimistic update), server baad me confirm kare, galat ho to wapas. Cache tabhi saaf jab data badla (tag se), purana data nahi dikhna.
7. **Do baar nahi, atakna nahi**: har likhne wali API me idempotency key (double tap / retry se do baar kaam nahi). Bahar ki har service (email, captcha, payment, storage) par timeout + retry. Koi service down ho to baaki app chalti rahe (graceful degradation), user ko saaf message.
8. **Speed budget CI me**: Lighthouse phone score aur page size limit, API p95 test. Fail = merge nahi.
9. **Load test**: har Part ke end par chhota test staging par. Part 12: Hostinger par **50,000 users** ka test. Uske baad har bade step (5 lakh, ...) se pehle us size ka test.

## 4. Abhi (Part 1) kya sahi hai, kya baaki
| Cheez | Halat |
|---|---|
| API login sessions DB me (server memory me nahi) | Sahi hai, stateless |
| Rate limit counters API ki memory me | Part 12 me Redis (1 server tak theek) |
| Redis, PgBouncer, queue worker | Part 12 (V5-10/11), ab sirf plan |
| Idempotency, timeout + retry, graceful degradation | Part 1 me: sab bahar ki service (email, captcha, Google) par timeout + retry; login / account ki likhne wali API me idempotency (Phase 1.12) |
| Cursor pagination, N+1 test | Har nayi list API ke saath (pehli list = Part 2 / 3) |
| Search service | Part 4 (website search) se pehle interface; pehle PostgreSQL |
| Speed budget CI (Lighthouse + page size + p95) | Chal raha hai (Phase 1.12); Phase 4.6 se website ke page aur uske API bhi |
| Public pages ka cache | Phase 4.6: photo 5 minute hosting ke net me; property wale page abhi cache me nahi (biki property turant hatni chahiye). Live server par Cloudflare, tag se safai |
| Load test | Har Part ke end par chhota staging test; Part 12 me 50k |

## 5. Owner ko kya karna hoga
Abhi kuch nahi. Part 12 par Hostinger KVM 2 lena hoga (pehle se plan me hai). 5 lakh users aane par bade server ka kharcha tab batayenge, aur ek hi line me poochenge.
