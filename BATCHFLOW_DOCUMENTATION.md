# BatchFlow — Complete End-to-End Project Documentation

> **Project Name:** `batchflow` (`v0.1.0`)  
> **Domain:** Multi-Tenant Coaching & Tuition Management Operating System (India-first: ₹0-fee UPI QR collections, IST timezone automation, 4-Portal role isolation)  
> **Production URL:** `https://batchflow-app.vercel.app`  
> **Repository:** `https://github.com/Faisalzar/BatchFlow.git` (`main`)

---

## Step 1: Tech Stack & Dependencies

### Core Framework & Language
- **Next.js:** `^15.5.29` (App Router, Turbopack/SWC, Security Headers + CSP in `next.config.ts`)
- **React & React DOM:** `^19.0.0` / `^19.3.1`
- **TypeScript:** `^5`
- **Tailwind CSS:** `^4` (`@tailwindcss/postcss`, `@custom-variant dark (&:where(.dark, .dark *));` in `src/app/globals.css`)
- **Database & Auth:** `@supabase/supabase-js` (`^2.120.0`), `@supabase/ssr` (`^0.12.7`) with local-storage fallback mode (`localDb`) when Supabase env vars are absent.
- **Validation:** `zod` (`^4.6.7`)

### UI, Motion, 3D & Media
- **3D & WebGL:** `three` (`^0.187.0`), `@types/three`, `ogl` (`^1.0.11`)
- **Animation & Smooth Scroll:** `framer-motion` (`^15.0.2`), `motion` (`^12.43.0`), `gsap` (`^3.15.1`), `@gsap/react` (`^2.1.2`), `lenis` (`^1.3.31`), `canvas-confetti` (`^1.9.4`)
- **Icons:** `lucide-react` (`^1.89.0`), `@hugeicons/react` (`^1.1.10`), `@phosphor-icons/react` (`^2.1.10`)
- **Charts, QR & PDF Export:** `recharts` (`^3.11.3`), `qrcode` (`^1.5.4`), `qrcode.react` (`^4.2.0`), `jsqr` (`^1.4.0`), `jspdf` (`^4.2.1`), `jspdf-autotable` (`^5.0.9`)
- **Notifications & Email:** `sonner` (`^2.0.8`), `web-push` (`^4.0.0`), `nodemailer` (`^10.6.6`)

### NPM Scripts (`package.json`)
- `npm run dev` — Start local development server (`next dev`)
- `npm run build` — Production Next.js build (`next build`)
- `npm run start` — Serve production build (`next start`)
- `npm run lint` — ESLint check (`next lint`)
- `npm run security:audit` — Dependency audit (`npm audit --audit-level=high`)
- `npm run verify:logic` — Run `scripts/verify-core-logic.mjs`

---

## Step 2: Design System, Fonts & Media Assets

### Typography (`src/app/fonts/` & `src/app/ruby-fonts.ts`)
All fonts are self-hosted `.woff2` files loaded via `next/font/local` (zero external font CDN network calls under strict CSP):
- **Display Font (`--font-display`):** `Bricolage Grotesque` (weights 400, 500, 600, 700)
- **Body & UI Font (`--font-body`):** `Plus Jakarta Sans` (weights 400, 500, 600, 700)
- **Editorial Italic Accent (`--font-instrument-italic`):** `Instrument Serif` (400 italic)
- **Additional Local Faces:** `Inter` (400–900), `Inter Tight` (400–700), `Poppins` (400–700), `JetBrains Mono` (500–600), `Caveat` (600–700 for handwriting hero reveal)

### Ruby Editorial Palette & Visual Components
- **Grounds:** Warm Alabaster `#EBE3E2` / `#FAF7F6` (Light Mode) · Deep Oxblood `#0E0307` / `#17060C` (Dark Mode)
- **Primary Accents:** Ruby `#BE123C` → Bright Crimson `#E11D48` · Soft Rose `#FDA4AF` / `#FB7185`
- **Custom Cursor:** `src/components/contact/StudioCursor.tsx` (desktop fine-pointer optical reticle cursor)
- **Logo & Theme Switcher:** `src/components/brand/Logo.tsx` (`variant="default" | "ruby"`, `onDark`) & `src/components/providers/ThemeProvider.tsx` (`ThemeToggle variant="default" | "ruby"`)
- **Boot & Loading:** `src/components/ui/BatchFlowLoader.tsx` (`BatchFlowLoader`, `BatchFlowBootSplash`)

### Static & Video Assets (`public/`)
- `public/manifest.json` & `public/sw.js` — PWA installability & Web Push background service worker
- `public/icon.svg` — Vector app icon
- `public/images/ostrel-hand-pen.jpg` — Hand-with-pen visual used for hero handwriting sequence
- `public/videos/student-books.mp4` — Local looping background video on `/student-login` (`2,851,552` bytes)
- `public/videos/parent-study.mp4` — Local looping background video on `/join` & `/join/[inviteCode]` (`1,708,385` bytes)

---

## Step 3: Public & Authentication Routes (`src/app/`)

| Route | File | Purpose & Visual Architecture |
| :--- | :--- | :--- |
| `/` | `src/app/page.tsx`, `src/components/home/HomeAscendClient.tsx`, `AscendBookCanvas.tsx` | **Ruby Editorial 3D Book Landing Page** — Fixed WebGL Three.js hardcover book that opens/rotates/closes on Lenis scroll, hand-pen `HandwritingHeroTitle`, Tutor + Parent + Student portal showcase. |
| `/contact` | `src/app/contact/page.tsx`, `contact-studio.css` | **Ruby Liquid-Glass Contact Studio** — Inquiry submission form routed to Admin inbox + optional SMTP/Web3Forms mail delivery. |
| `/login` | `src/app/login/page.tsx`, `login-keylight.css` | **50/50 Split Keylight Ruby Login** — Left keyhole atmosphere + 42s frosted testimonial marquee + coaching trust logos; Right Tutor/Parent switcher, Remember Email, Email/Phone OTP Forgot Password modal, plus quick links to `/join` and inline Student PIN vault. **Strictly blocks admin accounts.** |
| `/register` | `src/app/register/page.tsx`, `register-studio.css` | **Asymmetric 3-Step Coaching Onboarding Studio** — Left `.reg-liquid-card` workbench (`01 Identity`, `02 Curriculum`, `03 Fees & Launch` with live slug availability, batch presets, Cash + Dynamic/Static UPI QR); Right sticky dark Ruby **Live Mini-Site Preview Card**. |
| `/student-login` | `src/app/student-login/page.tsx` | **Fullscreen Books Video (`student-books.mp4`) + Centered Ruby Glass Card** — Student ID (`CLS-101`) + 4-digit PIN authentication (`How to Get Access` guide tab included). |
| `/join` & `/join/[inviteCode]` | `src/app/join/page.tsx`, `src/app/join/[inviteCode]/page.tsx`, `JoinInviteClient.tsx` | **Fullscreen Study Video (`parent-study.mp4`) + Centered Ruby Glass Card** — Class Invite Code lookup + Parent registration with automatic phone-based sibling linking. |
| `/join-staff/[token]` | `src/app/join-staff/[token]/page.tsx` | Co-teacher / assistant staff invite acceptance link. |
| `/reset-password` | `src/app/reset-password/page.tsx` | Recovery password reset landing page. |
| `/t/[slug]` | `src/app/t/[slug]/page.tsx`, `MiniSiteClient.tsx` | **Public Coaching Mini-Website** — Shareable institute page with batches, subjects, schedule highlights, and parent admission inquiry form. |
| `/admin` | `src/app/admin/page.tsx`, `AdminLoginGate.tsx` | **Strict Route-Locked Platform Admin Vault** — Only `/admin` accepts `super_admin` login credentials; renders multi-tenant platform overview once authenticated. |

---

## Step 4: Four Isolated Role Portals & Core Features

All workspace data flows through `src/lib/data-provider.tsx` (`useClassora`) and `src/components/layout/DashboardShell.tsx`, enforced by PostgreSQL Row Level Security (RLS) in Supabase.

### 1. Tutor Workspace (`/tutor/*`)
- `/tutor` — Overview dashboard, KPIs, inquiries summary, and quick actions.
- `/tutor/students` — A–Z student roster (`AlphabetJumpBar`), `PeopleSubNav`, add/edit student profiles, enable/reset Student ID & 4-digit PIN, parent linking status, unlinked alerts, and safe student/parent removal.
- `/tutor/parents` — Dedicated Parents view showing linked children, fee summary, and unlinked warning flags.
- `/tutor/attendance` — Morning/Evening session attendance, single-mark daily protection, IST EOD auto-absent with undo exclusions (`src/lib/attendance-eod.ts`), and 1-second QR Door Check-In (`QrCheckInModal.tsx`).
- `/tutor/fees` — Month-wise itemized fee billing (respecting student join date), Cash & Direct ₹0-commission UPI verification (`src/lib/upi.ts`), Installment/Package fee plans & Monthly Expense Book (`InstallmentsAndExpensesPanels.tsx`), and professional PDF receipts (`src/lib/pdf-generator.ts`).
- `/tutor/homework` — Multi-image homework assignment & review modal (`ImageLightboxModal.tsx`), Approve Done (`+Stars/XP`) or Wrong/Resubmit with tutor remark.
- `/tutor/tests` — Custom tests & timed, attempt-limited Exit Quizzes with edit capability and per-student score/answer breakdown.
- `/tutor/materials` — Permanent Study Material & Notes Vault (PYQs / Formula sheets).
- `/tutor/schedule` — Weekly Timetable, Extra Class / Reschedule Alerts, and Tuition Holiday & Weekly-Off Calendar (auto-skips EOD absent).
- `/tutor/achievements` — Gamified Stars/XP level progression & Tutor-issued Certificates with memory photo uploads.
- `/tutor/messages` — Real-time Tutor ↔ Parent chat with `!Important` flag & mobile Web Push notifications (`PushNotificationBanner.tsx`).
- `/tutor/settings` — Institute profile, UPI ID / QR setup, Co-teacher/Assistant Staff permissions (`StaffManagementCard.tsx`, `src/lib/staff-permissions.ts`), and password management.

### 2. Parent Portal (`/parent/*`)
- `/parent` — Multi-child switcher (`SiblingSwitcher.tsx`), unlinked child connect card (`UnlinkedParentConnectCard.tsx`), attendance stats, homework submission (multi-page upload + student note), and certificates.
- `/parent/fees` — Month-wise pending & paid breakdown, dynamic UPI QR payment + UTR/proof submission, and downloadable PDF receipts.
- `/parent/progress` — Date-range filtered Progress & Report Card PDF downloads, test scores, and attendance history.
- `/parent/resources` — Access shared Study Material & Notes Vault and holiday/timetable alerts.
- `/parent/achievements` — Child's Star/XP level progress and earned Certificates gallery.
- `/parent/messages` — Real-time chat with tutor + `!Important` priority indicators & mobile PWA push opt-in.

### 3. Student Portal (`/student`)
- `/student` — Protected by HMAC-signed HttpOnly session cookie (`STUDENT_SESSION_SECRET`, `src/lib/student-session.ts`). Zero access to fee/invoice records; includes Homework uploads & edits, Streak & XP progress, Notes Vault, Exit Quizzes (resumes progress cleanly on page reload with attempt/timer enforcement), and Achievements/Certificates.

### 4. Platform Founder Console (`/admin`)
- `/admin` — Multi-tenant tuition directory, plan tier (`free`, `pro`, `center`) & student seat quota inspector, suspension workflows, CSV/PDF platform audit exports, Contact Us inbox, Storage usage monitor (`/api/admin/storage`), and System Error Alert monitor (`/api/admin/alerts`, `src/lib/error-monitor.ts`).

---

## Step 5: API Route Handlers (`src/app/api/`)

| Endpoint | Responsibility |
| :--- | :--- |
| `POST /api/auth/login` | Rate-limited email/password sign-in (`portal: 'tutor' \| 'parent' \| 'admin'`). Rejects `super_admin` on Tutor/Parent portals (`403`) and non-admins on `/admin` (`403`). |
| `POST /api/auth/register` | Atomic server-side Tutor + Tuition workspace creation (`014_signup_atomicity_ratelimit_alerts.sql`). |
| `POST /api/auth/forgot-password` | Email OTP or Phone-lookup password reset (`nodemailer` / Resend / Supabase recovery). |
| `POST /api/student/login` & `logout` & `GET /api/student/me` | Student ID + 4-digit PIN authentication & HMAC cookie session lifecycle. |
| `POST /api/student/action` & `upload` | Authenticated student homework submission, quiz progress/submission, and validated media upload (`src/lib/file-validation.ts`). |
| `POST /api/inquiries` | Public admission inquiry submission from `/t/[slug]`. |
| `POST /api/contact` | Public contact form submission to `contact_messages` + alerts. |
| `POST /api/push/subscribe` & `send` | VAPID Web Push subscription storage and mobile push delivery (`web-push`). |
| `POST /api/tutor/staff` & `join-staff` | Assistant/co-teacher invite creation, permission updates, and acceptance. |
| `POST /api/attendance/auto-absent` & `GET /api/cron/auto-absent` | IST EOD auto-absent sweep (`CRON_SECRET` protected for Vercel Cron). |
| `GET /api/admin/alerts` & `storage` | Platform error monitoring and Supabase storage quota metrics. |
| `POST /api/bot-challenge` & `client-error` & `GET /api/health` | Bot protection token check (`src/lib/bot-protection.ts`), client crash reporting, and health check. |

---

## Step 6: Database Schema & Migrations (`supabase/migrations/`)

Apply sequentially in Supabase SQL Editor (`001` through `015`):
1. `001_initial_schema.sql` — Core tables (`tuitions`, `profiles`, `students`, `attendance`, `fees`, `inquiries`, etc.) & RLS foundations
2. `002_admin_suspension_fields.sql` — Tenant active status & suspension reason fields
3. `003_contact_messages.sql` & `003_student_portal_share_and_parent_link.sql` — Contact inbox + Student PIN login & phone parent linking
4. `004_parents_messages_push_reset_and_unlink_fix.sql` — Portal messages, push subscriptions, OTP reset RPC, parent unlink metadata
5. `005_realtime_messages_publication.sql` — Supabase Realtime publication for live parent/tutor chat
6. `006_attendance_eod_exclusions.sql` — EOD auto-absent exclusion tracking
7. `007_quiz_attempts_timer_and_edit.sql` — Exit quiz timers, attempt limits, and resume state
8. `008_remove_parent_student_and_homework_multi.sql` — Safe student/parent removal & multi-image homework
9. `009_homework_revision_tutor_star_xp_and_streak.sql` — Resubmit workflow, approval stars/XP, and homework streaks
10. `010_homework_student_note_and_storage_stats.sql` — Student homework notes & storage stats RPC
11. `011_stars_xp_and_certificates.sql` — Unified Stars/XP leveling & Certificates archive
12. `012_holidays_vault_staff_installments_schedule.sql` — Holidays, Notes Vault, Co-Teacher permissions, Fee Installments, Expenses, Timetable
13. `013_performance_indexes_and_batch_rpc.sql` — Query indexes & N+1 elimination RPCs
14. `014_signup_atomicity_ratelimit_alerts.sql` — Atomic registration, distributed DB rate-limiting (`src/lib/rate-limit.ts`), and system alerts
15. `015_comprehensive_security_hardening.sql` — Final strict RLS policies, privilege-escalation blocks, and field-tampering locks

---

## Step 7: Security Architecture

- **CSP & Security Headers (`next.config.ts`):** `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, and strict `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`).
- **Admin Isolation:** `super_admin` login is blocked on `/login` (`403`) and permitted exclusively through `/admin`.
- **Rate Limiting & Bot Protection:** Distributed IP & per-account rate limiting (`src/lib/rate-limit.ts`), honeypot + signed challenge tokens + optional Cloudflare Turnstile (`src/lib/bot-protection.ts`).
- **Sanitization & Upload Safety:** CSV formula escaping & HTML sanitization (`src/lib/sanitize.ts`), strict MIME/size file checks (`src/lib/file-validation.ts`), and cryptographic helpers (`src/lib/crypto.ts`).

---

## Step 8: Environment Variables

Set these in `.env.local` (development) and Vercel Project Environment Variables (production):

- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), `SUPABASE_SERVICE_ROLE_KEY` (server-only)
- **Sessions & Cron:** `STUDENT_SESSION_SECRET`, `CRON_SECRET`
- **Site & Push (PWA):** `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- **Email / Alerts / Bot Protection:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `CONTACT_RECEIVER_EMAIL`, `ALERT_EMAIL`, `ALERT_WEBHOOK_URL`, `WEB3FORMS_ACCESS_KEY`, `TURNSTILE_SECRET_KEY`

---

## Step 9: Verification & Test Scripts (`scripts/`)

1. **`scripts/verify-core-logic.mjs` (`npm run verify:logic`):** Tests 10-digit Indian mobile normalization, strong password rules, HTML/CSV/URL sanitization, A–Z sorting, join-date billing rules, IST rollover, holidays, EOD undo exclusions, and itemized fee math.
2. **`scripts/verify-scale-and-ratelimit.mjs`:** Verifies concurrent signup atomicity and rate-limit enforcement.
3. **`scripts/verify-security-checklist.mjs`:** Automated verification against security hardening checklist items.

---

## Step 10: Local Development & Production Deployment

1. **Install & Configure:**
   ```bash
   npm install
   # Add .env.local with Supabase, secrets, and optional SMTP/VAPID keys
   ```
2. **Run Locally & Verify:**
   ```bash
   npm run lint
   npm run verify:logic
   npm run build
   npm run dev
   ```
3. **Deploy to Production (Vercel + GitHub):**
   - Push to `main` (`git push origin main`).
   - Vercel automatically builds Next.js, optimizes routes/assets, and updates **`https://batchflow-app.vercel.app`**.
