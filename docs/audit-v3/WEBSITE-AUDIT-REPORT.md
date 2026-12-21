# BatchFlow — Website Audit Report (V3.0 Baseline)

**Target Audited:** `https://batchflow-app.vercel.app` (baseline commit `40d4887`) & local production build (`http://localhost:3009`)  
**Audit Date:** 2026-12-21

---

## 1. Baseline Findings Summary

| Area | Baseline Observation (`40d4887`) | Severity | Final Status |
| :--- | :--- | :--- | :--- |
| **320px/360px Mobile Header Overflow** | Unauthenticated `Start Free` / `Open navigation menu` overflowed `320px` on `/` (`right: 344.36px`) and `/contact` (`right: 350.2px`); authenticated `Portal` pill also overflowed `320px` & `360px`; `/register` `"Sign in instead"` overflowed `320px` & `360px` (`right: 363px`). | Critical | **PASS** (fixed for both signed-out and signed-in headers) |
| **Mobile Touch Target Size** | Header menu buttons were `32x32` (`<44px`), drawer `"Log in to Existing Account"` was `38px`, footer buttons lacked vertical spacing. | High | **PASS** (`h-11 w-11` / `44x44` + `min-h-[44px]` + `py-1.5`) |
| **Crawl Directives (`robots.txt` & `sitemap.xml`)** | `/robots.txt` and `/sitemap.xml` returned `HTTP 404` in live production. | Critical | **PASS** (App Router `src/app/robots.ts` & `src/app/sitemap.ts` returning `200`) |
| **Custom 404 Page** | Unknown URLs returned default unbranded Next.js 404. | Medium | **PASS** (`src/app/not-found.tsx` returns branded HTTP `404`) |
| **Canonical & Structured Data (JSON-LD)** | `link[rel="canonical"]` was `null` and `application/ld+json` count was `0` on public pages. | High | **PASS** (canonical + `Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`, `ContactPage` added) |
| **Homepage `<h1>` Concatenation** | DOM `h1` `textContent` read `"Smarter CoachingManagement"` (no whitespace between lines 1 and 2). | Medium | **PASS** (`"Smarter Coaching Management"`) |
| **Dedicated Legal Pages (India)** | Legal details lived only in modal popups; no indexable `/privacy`, `/terms`, or `/refund-policy` routes. | High | **PASS** (published dedicated pages & footer links) |
| **OpenGraph Image (`opengraph-image`)** | `og:image` pointed only to `/icon.svg`; adding `/opengraph-image` initially hit Satori `₹` dynamic-font `400` during `next build`. | Medium | **PASS** (1200×630 PNG `/opengraph-image` renders cleanly with 0 build errors) |
| **Lighthouse Accessibility (`/` Desktop & Mobile)** | Scored `90` due to missing `<main>` landmark, footer `text-amber-500` contrast on light beige, and small footer button spacing. | Medium | **PASS** (`100` Accessibility on both Mobile & Desktop after fixes) |
| **Contact Tel/Mail Clickability** | `/contact` phone (`+91 88796 06491`) and email (`zariwalafaisal@gmail.com`) lacked `tel:` and `mailto:` anchors. | Medium | **PASS** (`tel:` & `mailto:` links verified) |
| **Mobile Lighthouse Performance (`TBT`)** | Three.js WebGL 3D book initialization on throttled mobile CPU yields `TBT 3,200 ms` (`Performance 66` mobile, `86` desktop). | Advisory | **PARTIAL** (Desktop `86` / `LCP 0.3 s`; Mobile throttled TBT driven by preserved 3D WebGL book animation) |
| **Unverified Business Legal Details** | Registered entity name, physical address, GSTIN, Grievance Officer SLA, formal retention periods absent from repo. | Governance | **REQUIRES CLIENT CONFIRMATION** (logged in `UNVERIFIED-INFORMATION.md`) |
