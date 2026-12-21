# BatchFlow — GEO, Entity & AI Visibility Report

**Primary Market:** India (`areaServed: "IN"`, `en_IN`, INR `₹` pricing)

---

## 1. Entity Graph & Brand Consistency

| Signal | Verified Value in Production Code | Where Declared |
| :--- | :--- | :--- |
| **Brand Name** | `BatchFlow` (`BatchFlow Coaching OS`) | `src/lib/seo.ts`, `src/app/layout.tsx`, UI components |
| **Canonical Domain** | `https://batchflow-app.vercel.app` (temporary until custom domain cutover) | `SITE_URL`, `canonical`, `sitemap.xml`, `robots.txt` |
| **Verified Support Email** | `zariwalafaisal@gmail.com` | `src/lib/seo.ts`, `/contact`, `/privacy`, `/terms`, `/refund-policy` |
| **Verified Support Phone / WhatsApp** | `+91 88796 06491` (`+918879606491`) | `src/lib/seo.ts`, `/contact` (`tel:` & `wa.me`), `/privacy`, `/refund-policy` |
| **Languages Declared** | `English`, `Hindi` (`Organization.contactPoint.availableLanguage`) | `src/lib/seo.ts` |

---

## 2. Local Coaching Mini-Sites (`/t/[slug]`)

- `src/app/sitemap.ts` queries `public_tuitions` (when Supabase is configured) to surface individual coaching institute micro-sites (`/t/[slug]`) for local search discovery.
- In local/offline builds without Supabase env vars, `sitemap.ts` gracefully falls back to the 9 verified static public routes.

---

## 3. Items Deliberately NOT Fabricated (Per V3.0 Non-Negotiable Accuracy Rules)

- Physical city/office street address (`LocalBusiness` / `PostalAddress` schema was **not** added because no verified street address exists in the codebase).
- Third-party review/rating aggregates (`AggregateRating` schema was **not** added because no verified external review counts exist).
- GSTIN / registered legal company name (flagged in `UNVERIFIED-INFORMATION.md`).
