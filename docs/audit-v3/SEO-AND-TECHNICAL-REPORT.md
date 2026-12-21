# BatchFlow — SEO & Technical Report

**Verified Against:** Local production server (`http://localhost:3009`, post-final edit) & Lighthouse SEO `100/100`

---

## 1. Crawlability & Indexing Matrix

| Signal | Baseline (`40d4887`) | Implemented State | Verification Status |
| :--- | :--- | :--- | :--- |
| `/robots.txt` | `HTTP 404` | `HTTP 200` (`text/plain`) with explicit rules + `Sitemap` | **PASS** |
| `/sitemap.xml` | `HTTP 404` | `HTTP 200` (`application/xml`) covering 9 static routes + dynamic `/t/[slug]` | **PASS** |
| Protected Portal `noindex` | Missing on `/tutor`, `/parent`, `/student`, `/reset-password` | `robots: { index: false, follow: false }` via layouts + `robots.txt` `Disallow` | **PASS** |
| Canonical Tags | `null` on `/`, `/contact`, `/register`, `/login`, `/student-login`, `/join` | Self-referencing canonical URLs anchored to `SITE_URL` | **PASS** |
| Custom 404 | Unbranded default | Branded Ruby Editorial `not-found.tsx` returning HTTP `404` | **PASS** |

---

## 2. On-Page Semantics & Social Previews

- **Root Locale & Theme Metadata (`src/app/layout.tsx` & `public/manifest.json`):** `en_IN` OpenGraph locale, Ruby Editorial `#BE123C` theme color, `#0E0307` splash background.
- **OpenGraph Image (`src/app/opengraph-image.tsx`):** `1200×630` PNG card verified `HTTP 200` (`image/png`) cleanly in Chromium/Edge.
- **Homepage `<h1>` Fix:** `HandwritingHeroTitle.tsx` previously concatenated lines without whitespace (`"Smarter CoachingManagement"`); fixed to `"Smarter Coaching Management"`.
- **Landmark Semantics:** Homepage content wrapped inside `<main id="main-content">` (`landmark-one-main` passes).
- **Structured Data (`src/lib/seo.ts`):**
  - `/`: `Organization`, `WebSite`, `SoftwareApplication` (`INR` Free `0`, Pro `399`, Institute `999`), and `FAQPage` (`4` questions matching visible `#faq` section).
  - `/contact`: `ContactPage` linked to BatchFlow founder email/phone (`+91 88796 06491`, `zariwalafaisal@gmail.com`).
