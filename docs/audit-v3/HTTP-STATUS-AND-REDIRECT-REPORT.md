# BatchFlow — HTTP Status & Redirect Report

**Test Environment:** `http://localhost:3009` (`next start`, post-rebuild) + baseline live check against `https://batchflow-app.vercel.app` (post-push live checks run in Phase 20 release step).

---

## 1. Local Production Route Status Matrix

| Method & Path | Observed HTTP Status | Content-Type / Behavior | Status |
| :--- | :--- | :--- | :--- |
| `GET /` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /contact` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /register` | `200` | `text/html; charset=utf-8` (redirects signed-in tutors to `/tutor`) | **PASS** |
| `GET /login` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /student-login` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /join` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /privacy` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /terms` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /refund-policy` | `200` | `text/html; charset=utf-8` | **PASS** |
| `GET /robots.txt` | `200` | `text/plain` | **PASS** |
| `GET /sitemap.xml` | `200` | `application/xml` | **PASS** |
| `GET /opengraph-image` | `200` | `image/png` (`1200×630`) | **PASS** |
| `GET /missing-404-check` | `404` | Branded Ruby Editorial custom 404 UI | **PASS** |
| `GET /api/health` | `200` | `application/json` (`ok: true`) | **PASS** |
| `POST /api/health` | `405` | Method Not Allowed | **PASS** |

---

## 2. Edge Middleware Redirects & Blocks (`src/middleware.ts`)

- **HTTP -> HTTPS Enforcement:** Behind reverse proxies (`x-forwarded-proto: http` on non-local hostnames), issues `308` permanent redirect to `https://` with edge security headers. Localhost checks bypass redirect cleanly.
- **Exploit / Dotfile Scanner Blocking:** Requests matching `/^\/(\.env|\.git|wp-admin|wp-login|phpmyadmin|phpinfo|\.DS_Store|\.htaccess|xmlrpc\.php)/i` return `404 Not Found`.
- **Automated Scanner User-Agent Blocking:** Vulnerability scanner UAs return `403` JSON (`BOT_BLOCKED`).
- **Rate-Limiting Observation:** `GET /api/contact` shares `RATE_LIMIT_POLICIES.contact` in `src/middleware.ts`, returning `429 Too Many Requests` after rapid repeated hits from one IP (observed during automated multi-reload QA; benign protection).
