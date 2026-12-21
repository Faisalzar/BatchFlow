# BatchFlow — Security & Backend Report

**Checks Executed:** `npm run security:audit`, `npm run verify:logic`, `.\node_modules\.bin\tsc.cmd --noEmit`, `npm run lint`, static review of `vercel.json`, `src/middleware.ts`, `src/app/api/contact/route.ts`, `src/app/api/health/route.ts`.

---

## 1. Dependency & Static Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| Dependency Vulnerability Audit | `npm run security:audit` (`npm audit --audit-level=high`) | **PASS** (`found 0 vulnerabilities`, exit `0`) |
| TypeScript Check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (`0` errors, exit `0`) |
| ESLint | `npm run lint` | **PASS** (`0` errors; pre-existing advisory warnings on legacy `<img>`/hook deps in internal portal routes) |
| Domain Logic Verification | `npm run verify:logic` | **PASS** (exit `0`) |

---

## 2. Edge & API Security Controls Verified

- **HTTP Security Headers (`vercel.json` + `src/middleware.ts`):**
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()`
  - `Cross-Origin-Opener-Policy: same-origin`
  - `X-Permitted-Cross-Domain-Policies: none`
- **Scanner & Exploit Blocking (`src/middleware.ts`):**
  - Blocks secret/CMS probes (`/.env`, `/.git`, `/wp-admin`, `/phpmyadmin`, etc.) with `404`.
  - Blocks vulnerability scanner User-Agents (`sqlmap`, `nikto`, `nuclei`, `ffuf`, etc.) with `403`.
- **Rate Limiting & Bot Protection:**
  - Endpoint-specific rate limits applied in `src/middleware.ts` (`auth_login`, `student_login`, `forgot_password`, `verify_email`, `auth_register`, `contact`, `inquiries`, `admin_alerts`, `api_global`) plus distributed checks inside API handlers (`POST /api/contact`).
  - Form endpoints (`/api/contact`) validate inputs strictly via `zod`, sanitize control characters (`stripControlChars`), enforce Indian 10-digit mobile checks (`getMobilePhoneError`), and run `verifyBotAndCsrf` (honeypot + challenge token).
- **Portal Isolation & Anti-Corruption:**
  - Public Tutor/Parent login blocks Admin credentials.
  - Saved attendance, fees, test scores, homework reviews, and certificates use write-once audit locks requiring logged Admin approval to unlock a single record edit.
  - Student Door QR uses a 20-second rotating cryptographic token (`POST /api/tutor/qr-checkin`).
