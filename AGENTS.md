# BatchFlow Engineering Operating System (Everything Claude Code / ECC Baseline)

This workspace adopts the **affaan-m/ECC** engineering optimization framework. These rules apply **on every prompt and every change** in `d:\Tuition website`.

## 0. Research & Reuse First (Before Editing)

- Search existing modules (`src/lib/`, `src/components/`, `supabase/migrations/`) first and reuse established project helpers, tokens, and patterns before writing anything new.
- Confirm library and browser API behavior against actual installed versions in `package.json` (`next`, `react`, `three`, `gsap`, `lenis`, `framer-motion`, `@supabase/supabase-js`) before changing code.
- Prefer clean, minimal, reversible changes scoped directly to the user's request.

## 1. Planning & Verification Discipline

- Diagnose root causes from exact source lines and browser/profiler evidence before editing (`name the cause before changing code`).
- Prefer test-first or verification-driven fixes (`scripts/verify-core-logic.mjs`, `tsc --noEmit`, `npm run lint`, `npm run build`, and headless browser inspection for UI/animation work).
- Run the project's verification loop (`verification-loop`) after final edits before reporting completion or pushing live. Never report skipped or stale checks as passing.

## 2. TypeScript, React & Next.js Coding Standards

- **Immutability:** Always return new copies rather than mutating arrays/objects in place. Keep React state minimal and lift animation values to GPU transforms / refs / uniforms rather than triggering per-frame React renders.
- **Strict Type Safety:** Avoid `any`; narrow `unknown` cleanly at boundaries and validate all API / form / URL payloads (`zod`, `src/lib/sanitize.ts`).
- **Focused Modules:** Keep functions concise with early returns and shallow nesting (`< 4` levels). Keep Client Components (`"use client"`) cleanly separated from Server Components and server-only secrets/service clients.

## 3. Web, React & Animation Performance Standards

- **Compositor-Only Motion:** Animate `transform` and `opacity` cleanly (`cubic-bezier(0.22, 1, 0.36, 1)`); never `transition: all` or animate layout properties (`width`, `height`, `top`, `left`, `margin`, `padding`).
- **WebGL & rAF Frame Budget (`<= 8ms–16ms`):**
  - Never trigger synchronous DOM reflows (`scrollHeight`, `getBoundingClientRect`) inside scroll or animation loops.
  - Never rebuild geometry normals or re-upload vertex buffers per scroll tick unless genuinely required; keep WebGL MSAA / texture mipmap filtering + anisotropy (`maxAnisotropy`) enabled so fine lines and edges never shimmer/flicker under 3D rotation.
  - Keep geometry seams separated (`polygonOffset` or distinct physical thickness gaps) to prevent depth-buffer Z-fighting during rotations/hinges.
- **Accessibility & Motion Safety:** Preserve keyboard focus rings, >= 44px touch targets, fine-pointer `@media (hover: hover)` gating, and `@media (prefers-reduced-motion: reduce)` fallbacks.

## 4. Security & Anti-Corruption Checklist (Mandatory Before Commit)

- Never hardcode secrets, tokens, fallback admin PINs, or private keys in client-reachable files.
- Enforce authentication, role/permission checks, `tuitions.is_active`, and same-origin CSRF checks on every mutation boundary.
- Sanitize all rendered or exported user data (`escapeHtml`, `escapeCsvFormulaCell`, `sanitizeSafeUrl`, `sanitizeSameOriginPath`).
- Never expose PostgreSQL secrets (`student_pin_hash`, OTP hashes, admin audit data) to unauthorized roles or PostgREST clients.

## 5. Relevant Project ECC Skills (Load On Demand)

- `coding-standards` · `frontend-patterns` · `react-patterns` · `react-performance` · `frontend-a11y` · `frontend-design-direction` · `nextjs-turbopack` · `backend-patterns` · `security-review` · `verification-loop` · `tdd-workflow` · `e2e-testing` · `deep-research` · `ecc-conventions`
