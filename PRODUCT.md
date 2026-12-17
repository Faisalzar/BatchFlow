# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are Indian tuition tutors and coaching institute owners (managing KG to 10th, 11th and 12th Jr. College, JEE / NEET, and degree or skill batches from 20 to 200+ active students). Secondary audiences visiting `/contact` are solo tutors launching their first digital workspace and parents or students troubleshooting portal access.

## Product Purpose

BatchFlow replaces paper registers, disconnected WhatsApp threads, and spreadsheet fee ledgers with an isolated multi-tenant operations workspace (covering Tutor, Parent, Student, and Platform Admin portals) so teachers spend time teaching instead of chasing attendance or pending fees. On the `/contact` surface specifically, success means coaching owners and institute directors request setup, batch migration, or tier upgrades directly or connect immediately via WhatsApp/email.

## Positioning

Unlike commission-charging edtech aggregators or generic ERP suites, BatchFlow takes ₹0 gateway commission on student fee collections (parents pay straight to the tutor's UPI ID/QR or in cash), separates Morning and Evening batch attendance with holiday-aware end-of-day absent automation, and links parents cleanly to student progress, homework photos, timed exit quizzes, and certificates via invite code and mobile number.

## Operating Context

Used on desktop laptops at coaching desks and on mid-range Android phones via installable PWA shortcuts during busy class hours (typically 9:00 AM to 9:00 PM IST and after evening batches). Owners frequently transition from handwritten fee books, SMS/WhatsApp reminders, and manual receipts.

## Capabilities and Constraints

- Existing tier structure on record: Free (`Up to 20 students`, `₹0 / month`), Pro (`21 to 200 students`, `₹999 / month`), and Institute (`200+ students`, `₹2,999 / month`).
- Direct founder support desk: WhatsApp/Mobile `+91 88796 06491`, support email `zariwalafaisal@gmail.com`.
- Working contact dispatch API at `src/app/api/contact/route.ts`: validates full name, 10-digit Indian mobile/WhatsApp number, email, topic, optional institute name, and message (with honeypot, timing token, and IP rate limiting), persists into `contact_messages` / Admin Inbox, and dispatches transactional email or Gmail/WhatsApp handoff.
- Must preserve working contact submission, bot protection (`BotProtectionFields`), theme switching compatibility, and mobile 390px accessibility without losing existing product details.

## Brand Commitments

- Brand name: **BatchFlow** (`ClassoraLogo` layered geometric mark in `src/components/brand/Logo.tsx`).
- Support & founder contact identity: `zariwalafaisal@gmail.com` and `+91 88796 06491`.
- Domain: `https://batchflow-app.vercel.app`.

## Evidence on Hand

- Live application codebase under `src/app/` (Landing page `/`, Tutor portal `/tutor/*`, Parent portal `/parent/*`, Student PIN portal `/student`, Public mini-site `/t/[slug]`, Contact page `src/app/contact/page.tsx`).
- Logo vector mark component at `src/components/brand/Logo.tsx` and app icon at `public/icon.svg`.
- No customer benchmark studies, third-party awards, or unverified metrics exist on record; do not fabricate statistics or customer counts.

## Product Principles

- Keep money direct: zero platform fee or settlement middleman on tuition fee payments.
- Protect tutor time: make routine class workflows (attendance, fee verification, batch setup) fast on both phone and laptop.
- Respect multi-tenant boundaries: isolate every coaching center's data cleanly and keep assistant teacher permissions scoped away from sensitive fee revenue where needed.

## Accessibility & Inclusion

Keyboard navigation, visible focus states, 4.5:1 body text contrast, clear inline form error guidance, and `prefers-reduced-motion` support across desktop laptops and 390px mobile phones.
