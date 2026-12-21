# BatchFlow — AEO Content & Answer Readiness Report

**Audit Date:** 2026-12-21  
**Primary Landing Route:** `/` (`src/app/page.tsx`, `src/components/home/HomeAscendClient.tsx`, `src/lib/seo.ts`)

---

## 1. Answer Engine Optimization (AEO) Improvements

- **Direct Question-and-Answer Section (`#faq`):** Added 4 visible FAQ cards under `"Common questions from coaching institutes"` covering:
  1. Fee payment commission (`₹0` BatchFlow gateway cut via direct tutor UPI ID/QR & cash recording).
  2. Parent & student sign-in mechanics (tutor-provisioned Parent 6-digit PIN / WebAuthn passkey + separate Student ID & 4-digit PIN).
  3. Anti-proxy 20-second rotating Door QR attendance tokens (single-use cryptographic time window).
  4. Multi-tenant isolation via PostgreSQL Row-Level Security (RLS).
- **Schema Synchronization (`FAQPage`):** `buildHomeJsonLd()` renders matching `FAQPage` JSON-LD sourced from the exact same `HOME_FAQS` array rendered in the UI (zero hidden/mismatched schema).
- **Clean Entity Copy (`<h1>`):** Fixed `"Smarter CoachingManagement"` DOM concatenation to `"Smarter Coaching Management"` so answer engines extract exact topic tokens.

---

## 2. AI Crawler & LLM Visibility Readiness

- `src/app/robots.ts` explicitly permits indexing of public routes for `Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, and `PerplexityBot` while excluding internal authenticated portals (`/tutor/`, `/parent/`, `/student/`, `/admin/`) and `/api/`.
- All public pricing claims (`Free ₹0`, `Pro ₹399`, `Institute ₹999`) remain synchronized between visible `PixelCard` tiers and `SoftwareApplication` JSON-LD offers (`INR`).
- Lighthouse **Agentic Browsing**: `100/100` (Mobile & Desktop).
