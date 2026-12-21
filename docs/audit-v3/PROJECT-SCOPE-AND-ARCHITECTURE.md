# BatchFlow — Project Scope & Architecture (V3.0 Audit)

**Generated:** 2026-12-21  
**Audit Mode:** EXISTING WEBSITE MODE (Production codebase at `d:\Tuition website`, live at `https://batchflow-app.vercel.app`)  
**Scope Preserved:** Ruby Editorial visual theme, Three.js 3D coaching register book (`AscendBookCanvas`), `HandwritingHeroTitle`, `PixelCard` pricing section, `HoldButton` destructive confirmations, `/contact` studio, `/register` 3-step workspace prospectus, and Tutor / Parent / Student / Admin portals were preserved without altering pricing numbers (`₹0`, `₹399`, `₹999` pending user's separate Cashfree/4-tier upgrade confirmation).

---

## 1. Tech Stack

- **Framework:** Next.js `15.5.31` (App Router, SSR + static generation + API routes), React `19`, TypeScript
- **Styling & UI:** Tailwind CSS, Framer Motion (`framer-motion`), Lenis smooth scroll (`lenis`), Three.js (`three`), Lucide & Phosphor icons
- **Backend / Data:** Supabase (`@supabase/supabase-js`) with PostgreSQL Row-Level Security (RLS) + Local Workspace Mode fallback
- **Security & Auth:** `@simplewebauthn` passkey authentication, HMAC-signed student session cookies, `zod` schema validation, `web-push`, `nodemailer`, distributed + in-memory rate limiting (`src/middleware.ts` & `src/lib/rate-limit.ts`)
- **Hosting & Cron:** Vercel (`vercel.json` defines `/api/cron/auto-absent` at `30 18 * * *` and strict HTTP security headers)

---

## 2. Route Architecture Inventory (Verified via `next build`)

| Route Type | Paths | Indexing Status |
| :--- | :--- | :--- |
| **Public Marketing & Info** | `/`, `/contact`, `/privacy`, `/terms`, `/refund-policy`, `/opengraph-image`, `/robots.txt`, `/sitemap.xml` | Indexable (`robots.txt` allows `/`) |
| **Public Onboarding / Auth Entry** | `/register`, `/login`, `/student-login`, `/join`, `/join/[inviteCode]`, `/join-staff/[token]`, `/t/[slug]` | Canonicalized public entry points (`t/[slug]` dynamic) |
| **Non-Indexable Utility / Protected** | `/reset-password`, `/aura-test`, `/admin`, `/tutor/*`, `/parent/*`, `/student` | `robots: { index: false, follow: false }` + disallowed in `robots.txt` |
| **API Endpoints** | `/api/health`, `/api/contact`, `/api/inquiries`, `/api/bot-challenge`, `/api/auth/*`, `/api/student/*`, `/api/tutor/*`, `/api/admin/*`, `/api/push/*`, `/api/cron/auto-absent`, `/api/corrections/*`, `/api/correction-requests`, `/api/client-error`, `/api/attendance/auto-absent` | Disallowed in `robots.txt`; rate-limited in `src/middleware.ts` |

---

## 3. Core Architecture Boundaries

1. **Multi-Tenant Portal Separation:** Tutor, Parent, Student, and Admin authentication flows are isolated (`admin` login restricted away from public Tutor/Parent portals; students cannot self-register publicly).
2. **Direct Tuition Fee Flow:** BatchFlow currently displays tutor-configured UPI IDs/QR codes and logs cash payments directly between parent/student and coaching institute (`₹0` BatchFlow commission).
3. **Anti-Corruption Write Locks:** Saved attendance, fees, test scores, homework reviews, and certificates are write-once locked; edits require a logged correction request and single-use administrator approval.
