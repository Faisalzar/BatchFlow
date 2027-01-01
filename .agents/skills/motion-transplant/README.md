# ⚡️ Motion Transplant

> **Reverse-engineer web animations from any URL, capture frame-accurate motion telemetry, and transplant them cleanly into your own codebase.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Compatible with Antigravity](https://img.shields.io/badge/Antigravity-Supported-9cf.svg)](https://antigravity.google)
[![Compatible with Claude Code](https://img.shields.io/badge/Claude%20Code-Supported-orange.svg)](https://claude.ai)
[![Compatible with Cursor & Windsurf](https://img.shields.io/badge/Cursor%20%26%20Windsurf-Ready-purple.svg)](https://cursor.com)
[![Status](https://img.shields.io/badge/Status-Production%20Ready-emerald.svg)]()

---

## 🎯 What is Motion Transplant?

Most AI agents struggle with motion design. Why?
- **Screenshots freeze time** — an agent can only see a single, static frame.
- **Source bundles are black boxes** — minified, obfuscated, and bound to proprietary DOM trees.
- **Parameters lie** — an easing might say `power1.out` in code, but callbacks, lerp physics, or custom scroll scrubbing alter the actual curve.

**Motion Transplant** is a specialized Agent Skill that solves this by converting dynamic web animations into **four measurable layers of empirical evidence**. The agent extracts the DOM skeleton, introspects parameters, mathematically samples the motion curves in real-time, builds a clean-room prototype, and **verifies the rebuild using mathematical curve fitting (RMSE < 0.02)** before integrating it into your project.

```
       ▲  [ Layer 4: Look ]         Slow-mo frames & visual depth cues
      ╱ ╲ [ Layer 3: Behavior ]     Per-frame sampling, cubic-bezier fit & RMSE (Ground Truth)
     ╱   ╲[ Layer 2: Parameters ]   GSAP, ScrollTrigger, CSS keyframes, WAAPI introspection
    ╱_____╲[ Layer 1: Structure ]   DOM hierarchy, layout constraints & transform-style
```

---

## ✨ Features

- 🔬 **Empirical Ground-Truth Sampling:** Built-in telemetry tools (`__motion` and `__fit`) capture real-time 60fps/120fps computed transforms directly from the browser runtime.
- 📐 **Automated Curve Fitting:** Identifies easings (`sine`, `power1-4`, `expo`, `back`, `circ`, or custom `cubic-bezier`) with root-mean-square error (RMSE) verification.
- 📜 **Scroll-Scrub & Physics Profiling:** Accurately maps scroll scrub distance, pin triggers, snap values, and smooth scroll (Lenis / Locomotive) lerps.
- 🛡️ **Clean-Room & Polite Engineering:** Never steals code, markup, fonts, or assets. Builds using minimal placeholder boxes and recreates animations natively with your brand's assets.
- 📱 **Responsive & Accessible by Default:** Integrates responsive overrides (`matchMedia`) and automatic `prefers-reduced-motion` fallbacks.

---

## 📦 Installation Guide

Install Motion Transplant into your favorite agent ecosystem in seconds.

### 1. Antigravity (Google)

#### Option A: Global Installation (Available across all projects)
Clone or copy the skill into your global Antigravity skills directory:

**macOS / Linux:**
```bash
git clone https://github.com/lakshya1282/motion-transplant.git ~/.agents/skills/motion-transplant
# or for Antigravity custom path:
git clone https://github.com/lakshya1282/motion-transplant.git ~/.gemini/antigravity/skills/motion-transplant
```

**Windows (PowerShell):**
```powershell
git clone https://github.com/lakshya1282/motion-transplant.git "$HOME\.agents\skills\motion-transplant"
# or for Antigravity custom path:
git clone https://github.com/lakshya1282/motion-transplant.git "$HOME\.gemini\antigravity\skills\motion-transplant"
```

#### Option B: Workspace Installation (Local to current project)
Install directly in your project root:
```bash
mkdir -p .agents/skills
git clone https://github.com/lakshya1282/motion-transplant.git .agents/skills/motion-transplant
```

---

### 2. Claude Code (Anthropic)

Add Motion Transplant to your Claude Code workspace or global config:

#### Global:
```bash
mkdir -p ~/.claude/skills
git clone https://github.com/lakshya1282/motion-transplant.git ~/.claude/skills/motion-transplant
```

#### Per Project:
```bash
mkdir -p .claude/skills
git clone https://github.com/lakshya1282/motion-transplant.git .claude/skills/motion-transplant
```

Alternatively, reference it in your project's `CLAUDE.md`:
```markdown
## Motion Transplant Skill
When capturing or reverse-engineering web animations, refer to the instructions in:
`.claude/skills/motion-transplant/SKILL.md`
```

---

### 3. Cursor & Windsurf

1. Clone into your project:
```bash
git clone https://github.com/lakshya1282/motion-transplant.git .agents/skills/motion-transplant
```

2. Add a rule in `.cursorrules` or `.windsurfrules`:
```markdown
When the user asks to transplant, copy, or rebuild an animation from a reference URL, invoke the Motion Transplant protocol documented in `.agents/skills/motion-transplant/SKILL.md`.
```

---

### 4. Codex, OpenCode, Aider, and Other Agents

Clone the repository anywhere in your path:
```bash
git clone https://github.com/lakshya1282/motion-transplant.git
```
Point your agent to `SKILL.md` in prompt context or include it in your system prompts.

---

## 🚀 How to Use

Simply prompt your agent with the `/motion-transplant` command or natural language instruction:

### Example Invocations

#### Specific Element Target
```
/motion-transplant https://linear.app The cards that flow into view on the Work section. Add it to my hero cards.
```

#### Discovery Mode
```
/motion-transplant https://stripe.com/sessions Find the most impressive scroll-driven animation on this site and transplant it into my portfolio showcase.
```

#### Interactive Hover / Cursor Effect
```
/motion-transplant https://family.co The magnetic hover and spring physics on the navigation buttons.
```

#### Complementing Design Systems (e.g., taste-engine / awwwards)
```
Capture the seed site's 2 best animations using motion-transplant, write specs, and integrate them into my landing page.
```

---

## 🔄 The 8-Phase Protocol

Motion Transplant operates through a rigorous 8-phase pipeline:

```mermaid
flowchart TD
    P1["1. Locate (Scan & Identify)"] --> P2["2. Capture (4 Evidence Layers)"]
    P2 --> P3["3. Write Spec (Markdown + JSON)"]
    P3 --> P4["4. Sandbox Rebuild (demo.html)"]
    P4 --> P5["5. Mathematical Verification (RMSE < 0.02)"]
    P5 -->|Needs adjustment| P4
    P5 -->|Verified Pass| P6["6. Integrate (Target Project)"]
    P6 --> P7["7. Responsive & Reduced Motion"]
    P7 --> P8["8. Clean Delivery Report"]
```

| Phase | Purpose | Output |
|---|---|---|
| **Phase 1: Locate** | Opens browser, detects frameworks (GSAP, ScrollTrigger, WAAPI, Lenis), scans DOM. | `motion/<id>/discover.json` |
| **Phase 2: Capture** | Collects structure, runs console introspection, real-time matrix sampler, and slow-mo frames. | `motion/<id>/curves/ref-*.json`, `motion/<id>/frames/` |
| **Phase 3: Spec** | Documents full timeline, triggers, staggers, and states with confidence labels. | `motion/<id>.spec.md`, `motion/<id>.json` |
| **Phase 4: Sandbox** | Builds an isolated, clean-room prototype using placeholder geometry. | `motion/<id>/demo.html` |
| **Phase 5: Verify** | Re-measures the sandbox with the same telemetry; validates RMSE (< 0.02) and stagger (±30ms). | `motion/<id>/verify.md` |
| **Phase 6: Integrate** | Maps parameters onto user's real markup with `data-motion` hooks; exports `init()` & `destroy()`. | `motion/<id>.js` |
| **Phase 7: Checks** | Mobile viewport checks, `prefers-reduced-motion`, touch alternatives. | Console error-free, responsive |
| **Phase 8: Delivery** | Concise (<120 words) report with attribution, verification status, and tweak instructions. | Final chat note |

---

## 🔬 Built-in Telemetry Toolkit

Motion Transplant includes 3 lightweight browser utilities injected during capture:

### 1. `Snippet A: Discover`
Inspects global timeline instances, running WAAPI animations, CSS `@keyframes`, and scroll triggers.
```javascript
// Detects GSAP, Lenis, ScrollTrigger, and active CSS/WAAPI animations
(() => { /* introspects runtime animation state */ })();
```

### 2. `Snippet B: Sampler (__motion)`
Samples high-resolution DOMMatrix transformations and computed styles at 60/120fps.
```javascript
// Time-based animations:
const series = await Promise.all([0, 1, 2].map(i => __motion.time('.card', 3000, i)));

// Scroll-scrubbed animations:
const rows = await __motion.scroll('.card', startPx, endPx, 60, 0);
```

### 3. `Snippet C: Fit (__fit)`
Extracts duration, stagger offsets, and identifies easing functions via least-squares optimization.
```javascript
// Fit easing curve and duration
console.log(__fit(series[0]));

// Compare reference curve against rebuild:
const diff = __fit.compare(refCurve, demoCurve);
// Returns: { rmse: 0.0124, maxDiff: 0.038 } -> PASS!
```

---

## 📁 Project Workspace Layout

When Motion Transplant runs in your project, it maintains an organized, modular structure:

```
my-project/
├── motion/
│   ├── INDEX.md               # Registry of captured animations
│   ├── hero-reveal.spec.md    # Detailed motion spec
│   ├── hero-reveal.json       # Raw curve & parameter telemetry
│   ├── hero-reveal.js         # Production module (init / destroy)
│   └── hero-reveal/
│       ├── demo.html          # Clean-room sandbox prototype
│       ├── verify.md          # Verification score & delta report
│       ├── curves/            # Reference vs Rebuild curve samples
│       └── frames/            # Slow-motion analysis frames
```

> **Note:** Add `motion/*/frames/` and `motion/*/curves/` to your `.gitignore`.

---

## ⚖️ Ethical & Clean-Room Standards

Motion Transplant follows strict clean-room engineering principles:
1. **Zero Asset Theft:** Never copies proprietary graphics, fonts, photography, or copy.
2. **Clean-Room Code Rebuild:** Rebuilds logic purely from mathematical spec parameters, never copy-pasting reference scripts or HTML.
3. **Respectful Crawling:** Respects robots.txt, rate limits requests, never bypasses authentication or bot protections.
4. **Mandatory Attribution:** Every generated motion spec and delivery report gives full credit to the original reference site.

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! Feel free to check the [issues page](https://github.com/lakshya1282/motion-transplant/issues).

---

## 📄 License

Distributed under the [MIT License](LICENSE). Free for personal and commercial use.
