# BatchFlow — Website Improvement Report (V3.0 Changes Implemented)

**Date:** 2026-12-21  
**Mode:** EXISTING WEBSITE MODE (no redesign of approved Ruby Editorial visuals, Three.js book, `PixelCard` pricing, or `HoldButton` UX)

---

## 1. Files Added

- `src/app/robots.ts` — Explicit crawler rules (`Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, `PerplexityBot`), `Disallow` on `/admin/`, `/tutor/`, `/parent/`, `/student/`, `/api/`, `/reset-password`, `/aura-test`, and `Sitemap` declaration.
- `src/app/sitemap.ts` — Dynamic XML sitemap covering public marketing, auth entry, legal routes, and published `public_tuitions` (`/t/[slug]`).
- `src/app/not-found.tsx` — Branded Ruby Editorial 404 recovery page with return links (`/`, `/login`, `/contact`, `/privacy`, `/terms`, `/refund-policy`).
- `src/app/opengraph-image.tsx` — Dynamic `1200×630` PNG OpenGraph social share card.
- `src/lib/seo.ts` — Centralized `SITE_URL`, verified support contact constants, `HOME_FAQS`, `buildHomeJsonLd()`, and `buildContactJsonLd()`.
- `src/components/legal/LegalPageShell.tsx`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, `src/app/refund-policy/page.tsx` — Dedicated Indian legal & data protection pages.
- `src/app/tutor/layout.tsx`, `src/app/parent/layout.tsx`, `src/app/student/layout.tsx`, `src/app/reset-password/layout.tsx` — Route-level `robots: { index: false, follow: false }` guards.

---

## 2. Files Modified

- `public/manifest.json` & `src/app/layout.tsx` — Aligned PWA `theme_color` / `background_color` with Ruby Editorial (`#BE123C` / `#0E0307`), set `en_IN` OpenGraph locale and Twitter card metadata.
- `src/app/page.tsx`, `src/app/contact/layout.tsx`, `src/app/login/layout.tsx`, `src/app/register/layout.tsx`, `src/app/student-login/layout.tsx`, `src/app/join/page.tsx` — Added canonical URLs and structured JSON-LD scripts (`/` and `/contact`).
- `src/app/aura-test/page.tsx` & `src/app/admin/layout.tsx` — Enforced `robots: { index: false, follow: false }`.
- `src/components/home/HandwritingHeroTitle.tsx` — Fixed `<h1>` DOM spacing to `"Smarter Coaching Management"`.
- `src/components/home/HomeAscendClient.tsx` — Eliminated `320px`/`360px` header overflow (signed-out `Start Free` and signed-in `Portal` pill hidden below `sm:`, keeping `RubyMobileDrawer`), increased mobile menu trigger to `44×44` (`h-11 w-11`), wrapped content in `<main id="main-content">`, added visible `#faq` 4-card AEO section (`HOME_FAQS`), replaced modal legal links with `/privacy`, `/terms`, `/refund-policy`, improved footer button padding (`py-1.5`), and upgraded footer contrast (`text-amber-800 dark:text-amber-400`).
- `src/components/home/RubyMobileDrawer.tsx` — Enforced `min-h-[44px]` on mobile drawer primary actions (`"Log in to Existing Account"`).
- `src/app/contact/page.tsx` — Eliminated `320px` header overflow (both unauthenticated & authenticated), resized menu button to `44×44`, added `tel:` & `mailto:` links on Contact Pass, linked dedicated legal pages, removed dead legal modal, and improved footer contrast (`text-amber-800 dark:text-amber-400`).
- `src/app/register/page.tsx` — Shortened `< sm` header CTA label to `"Sign in"` (`min-h-[40px]`) to fix `320px`/`360px` overflow and added `/privacy`, `/terms`, `/refund-policy` links.
- `src/app/login/page.tsx` — Replaced modal-only legal buttons with direct links to `/terms`, `/privacy`, `/refund-policy`, `/contact` and removed dead `legalTab` modal code.
