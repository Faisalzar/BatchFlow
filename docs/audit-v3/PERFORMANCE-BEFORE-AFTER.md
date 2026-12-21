# BatchFlow — Performance Before & After Report

**Measurement Tool:** `npx lighthouse` (`13.9.1`) running headless Microsoft Edge against local `next start` production build (`http://localhost:3009/`).  
**Honest Scope Note:** Lighthouse was run after V3.0 SEO/mobile fixes (`Before A11y Polish`) and again after fixing the 3 homepage Accessibility/contrast/target-size issues (`After Final Polish`). Pre-V3.0 remote baseline (`40d4887`) was audited for layout/HTTP/SEO via Chromium subagent, not Lighthouse.

---

## 1. Lighthouse Category Scores (`/`)

| Category | Mobile (Before A11y Polish) | Mobile (After Final Polish) | Desktop (Before A11y Polish) | Desktop (After Final Polish) |
| :--- | :---: | :---: | :---: | :---: |
| **Performance** | `66` | `66` | `74` | **`86`** |
| **Accessibility** | `90` | **`100`** | `90` | **`100`** |
| **Best Practices** | `100` | **`100`** | `100` | **`100`** |
| **SEO** | `100` | **`100`** | `100` | **`100`** |
| **Agentic Browsing** | `100` | **`100`** | `100` | **`100`** |

---

## 2. Core Web Vitals & Timing Metrics (Final Build)

| Metric | Mobile (`lh-mobile-after.json`) | Desktop (`lh-desktop-after.json`) | Assessment |
| :--- | :--- | :--- | :--- |
| **First Contentful Paint (FCP)** | `1.4 s` (`0.97`) | `0.3 s` (`1.00`) | **PASS** |
| **Largest Contentful Paint (LCP)** | `1.4 s` (`1.00`) | `0.3 s` (`1.00`) | **PASS** |
| **Cumulative Layout Shift (CLS)** | `0` (`1.00`) | `0.007` (`1.00`) | **PASS** |
| **Total Blocking Time (TBT)** | `3,200 ms` (`0.02`) | `260 ms` (`0.66`) | **PARTIAL** (throttled mobile CPU bound by Three.js 3D Book WebGL scene + handwriting canvas) |
| **Speed Index** | `5.5 s` (`0.55`) | `2.0 s` (`0.63`) | **PARTIAL** |
| **Time to Interactive (TTI)** | `12.3 s` (`0.15`) | `1.7 s` (`0.98`) | **PASS** on Desktop / **PARTIAL** on Mobile |

---

## 3. Build Bundle Sizes & Fix Impact

- `/` First Load JS: `628 kB` (shared runtime `103 kB`; page chunks include Three.js 3D Book + Framer Motion + Lenis).
- Removed Satori `/opengraph-image` runtime font-download HTTP `400` error (`Failed to load dynamic font for ₹`) by switching `"₹0"` to `"Zero"` inside `src/app/opengraph-image.tsx`.
- Accessibility jumped from **`90` -> `100`** (`0` failing audits) on both Mobile and Desktop by wrapping `/` in `<main id="main-content">`, fixing footer `text-amber-800 dark:text-amber-400` contrast, and giving footer links `py-1.5` touch spacing.
