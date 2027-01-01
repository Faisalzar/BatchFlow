---
name: motion-transplant
description: Captures a specific animation from any reference website (GSAP, CSS, Web Animations, scroll-driven, hover, drag) as a structured motion spec with measured timings, easings, triggers and frame evidence, rebuilds it in a sandbox, verifies the rebuild matches by comparing sampled curves, then integrates it into the user's own project with their own content and assets. Use when the user points at a site and says they like an animation, card flow, scroll effect, hover effect, text reveal or page transition and wants it in their own site.
---

# Motion Transplant

You take one animation from a reference site and re-create it in the user's project, with their content and their visual identity.

## The core idea (why this works)

An AI agent cannot watch motion. A screenshot is one frozen frame. The site's source is minified and tied to its own markup. So you translate every animation into **four layers of evidence** that an agent can read, then rebuild from that spec and **verify the rebuild by measuring it the same way**.

| Layer | Question it answers | How you get it |
|---|---|---|
| 1. Structure | What moves, and what is it nested in? | DOM skeleton, initial and final computed styles |
| 2. Parameters | What are the numbers? | Library introspection (GSAP, ScrollTrigger, CSS, Web Animations) |
| 3. Behavior | What does it actually do over time? | Per-frame sampling, easing fit, stagger offsets |
| 4. Look | What does it feel like? | Slow-motion or scroll-stepped frames |

Parameters can lie (an ease might be overridden, a value may be set in a callback). Behavior can't. That's why the build is checked against sampled curves, not against the source code.

## Example invocations

- `/motion-transplant https://example.com. The cards that flow in on the Work section. Add it to my hero.`
- `/motion-transplant https://example.com. Find the most impressive animation on this site and add it to my project.` (discovery mode)
- Used inside the taste-engine skill: capture the seed site's 2 or 3 best animations instead of only writing them into a table.

## Tools you use

Browser agent (visit, scroll, hover, click, screenshot, run snippets in the page console), terminal (dev server, node, file checks), file editing, and a separate agent or fresh conversation for review if available.

## Operating rules

1. **One animation at a time.** Finish capture, rebuild and verify before starting another.
2. **Measure, don't guess.** Every value in the spec is labeled `measured`, `inferred` or `guessed`.
3. **Clean room.** Build from the spec only. Never paste the reference's code, markup, text, images, icons, fonts or video. Use placeholder boxes in the sandbox and the user's own content in the project.
4. **Polite.** Browse like a visitor. Never log in, never bypass a login wall, captcha or block. If you fetch anything in the terminal, read robots.txt first, wait at least a second between requests and stop on 403 or 429. Save only text (HTML, CSS, JS) for analysis, never media.
5. **Verify with the same instruments** you captured with (Phase 5) before integrating.
6. **Credit** the reference site in the delivery note.
7. Keep chat narration short.

## Folder layout

```
motion/
  INDEX.md                  one line per captured animation (id, source, trigger, tags)
  <id>.spec.md              the motion spec (Phase 3)
  <id>.json                 the same spec as data (parameters and curves)
  <id>/frames/              private study frames (add to .gitignore)
  <id>/curves/              sampled curves from the reference and from our rebuild
  <id>/demo.html            sandbox rebuild with placeholder boxes
  <id>/verify.md            verification table
```

Add `motion/*/frames/` and `motion/*/curves/` to `.gitignore`.

## Phase 1: Locate

1. Open the URL in the browser agent. Wait for the loader to finish.
2. **Scroll the whole page slowly, top to bottom and back**, so lazy-initialized animations are created. Hover over the interactive-looking elements once.
3. Run **Snippet A (Discover)** and save the JSON to `motion/<id>/discover.json`. Run it again at 2 or 3 scroll positions, because running animations only show up while they are running.
4. Match the user's description ("cards flowing") to candidates by section, trigger type and screenshots. If the description is vague, shortlist up to 3 candidates with a screenshot each and a one-line description. If the user is present, ask which one. If unattended, pick the best match, say so, and continue.
5. Write down: section name, trigger type (`load`, `scroll-scrub`, `scroll-toggle`, `hover`, `click`, `drag`, `cursor`, `loop`), the main library, and the CSS path of the animated wrapper and the items.

### Snippet A: Discover

```js
// === DISCOVER ===
(() => {
  const path = el => {
    if (!(el instanceof Element)) return String(el);
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && parts.length < 4; n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      if (n.id) { parts.unshift(s + '#' + n.id); break; }
      const cls = [...n.classList].slice(0, 2).join('.');
      parts.unshift(cls ? s + '.' + cls : s);
    }
    return parts.join(' > ');
  };
  const prim = v => {
    if (typeof v === 'function') return 'fn';
    if (v instanceof Element) return path(v);
    if (Array.isArray(v)) return v.slice(0, 8).map(prim);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 12).map(([k, x]) => [k, prim(x)]));
    return v;
  };
  const out = {};
  try {
    out.libs = { gsap: !!window.gsap, ScrollTrigger: !!window.ScrollTrigger, Flip: !!window.Flip,
      SplitText: !!window.SplitText, Draggable: !!window.Draggable, Observer: !!window.Observer,
      MotionPath: !!window.MotionPathPlugin, lenis: !!window.Lenis || !!window.lenis,
      locomotive: !!window.LocomotiveScroll, three: !!window.THREE, lottie: !!window.lottie,
      framer: !!document.querySelector('[data-framer-name]') };
    // elements GSAP has touched (works even if gsap is not exposed as a global)
    out.gsapTouched = [...document.querySelectorAll('body *')].filter(e => e._gsap).slice(0, 80).map(path);
    // running CSS animations, CSS transitions and Web Animations
    out.running = document.getAnimations().slice(0, 80).map(a => {
      const e = a.effect, t = e && e.getComputedTiming ? e.getComputedTiming() : {};
      return { target: e && e.target ? path(e.target) : null, kind: a.constructor.name,
        name: a.animationName || a.transitionProperty || 'waapi', duration: t.duration, delay: t.delay,
        easing: t.easing, iterations: t.iterations,
        scrollDriven: !!(window.ScrollTimeline && a.timeline instanceof ScrollTimeline) };
    });
    out.keyframes = [];
    for (const sh of document.styleSheets) {
      try { for (const r of sh.cssRules) if (r.type === CSSRule.KEYFRAMES_RULE) out.keyframes.push(r.name); } catch (e) {}
    }
    const node = (c, depth) => {
      const base = { start: +c.startTime().toFixed(3), dur: +c.duration().toFixed(3) };
      if (typeof c.getChildren === 'function')
        return { ...base, kind: 'timeline',
          children: depth < 4 ? c.getChildren(false, true, true).slice(0, 60).map(k => node(k, depth + 1)) : '...' };
      return { ...base, kind: 'tween', targets: c.targets().slice(0, 6).map(path),
        vars: (({ parent, ...rest }) => prim(rest))(c.vars) };   // drop GSAP's internal parent timeline
    };
    if (window.ScrollTrigger) out.scrollTriggers = ScrollTrigger.getAll().map(t => ({
      trigger: path(t.trigger), start: prim(t.vars.start), end: prim(t.vars.end),
      startPx: Math.round(t.start), endPx: Math.round(t.end), scrub: t.vars.scrub, pin: !!t.vars.pin,
      snap: prim(t.vars.snap), toggleActions: t.vars.toggleActions,
      animation: t.animation ? node(t.animation, 0) : null }));
    if (window.gsap) out.gsapGlobal = gsap.globalTimeline.getChildren(false, true, true).slice(0, 80).map(c => node(c, 0));
  } catch (e) { out.error = String(e); }
  console.log(JSON.stringify(out, null, 1));
})();
```

If the output is large, have the browser agent write it to a file in chunks instead of reading it all into the conversation.

## Phase 2: Capture (all four layers)

### Layer 1: Structure

- Record the DOM skeleton of the animated area with **text and media stripped**: tags, nesting, item count, roles.
- For the wrapper and 2 or 3 items, record computed `position`, `overflow`, `perspective`, `transform-style`, `will-change`, `z-index`, `display`, sizes in `vw/vh` terms, `gap`, and `clip-path`.
- Capture the **initial state** (before the trigger) and **final state** with Snippet B's `read`.

### Layer 2: Parameters

- **If GSAP is present:** Snippet A already lists tweens, timelines, `vars` (from, to, duration, ease, stagger, delay) and ScrollTrigger config (start, end, scrub, pin, snap, toggleActions). Note which plugins are used. In the output, `ease: "fn"` means GSAP's default ease (power1.out) or a custom function, so take the real curve from Layer 3.
- **If GSAP isn't exposed but `gsapTouched` is not empty:** GSAP is bundled. Read the saved JS text and search for `.fromTo(`, `.from(`, `.to(`, `.timeline(`, `ScrollTrigger`, `stagger`, `ease:`, `CustomEase`, `lerp`. Treat values found this way as `inferred` until Layer 3 confirms them.
- **CSS or Web Animations:** Snippet A's `running`, `keyframes`, and the stylesheet text give durations, easings and keyframes. For scroll-driven CSS, check for `animation-timeline`.
- **Smooth scroll:** record Lenis or Locomotive presence and options (`lerp`, `duration`) from the JS text.
- **Canvas or WebGL:** the DOM can't describe it. Describe the effect from frames, note the likely library (Three.js, OGL, PixiJS) and mark everything `guessed`. If your browser agent can inject a script before page load, you can log shader sources and uniforms, but treat this as an advanced step.

### Layer 3: Behavior (the ground truth)

Load **Snippet B (Sampler)** and **Snippet C (Fit)** in the page console.

**Time-based animations** (load, scroll-toggle, hover, click):

```js
// 1. Start sampling, 2. then trigger the animation (scroll into view, hover, click)
const series = await Promise.all([0, 1, 2, 3, 4].map(i => __motion.time('.card', 3500, i)));
console.log(JSON.stringify(__fit(series[0])));            // easing + duration for item 0
console.log(JSON.stringify(__fit.starts(series)));         // start time per item, so you can read the stagger
```

**Scroll-scrubbed animations:** use the ScrollTrigger `startPx` and `endPx` from Snippet A.

```js
const rows = await __motion.scroll('.card', startPx, endPx, 60, 0);
console.log(JSON.stringify(__fit(rows)));   // here "time" is scroll progress, so you see the scrub curve
```

If a smooth-scroll library is active, increase `settle` (the last argument of `scroll`) until the values stop lagging behind the scroll position.

Sampling rules that keep the fit honest:
- Sample long enough to include the **end** of the motion (the fit measures from the first sample to the last).
- A **round trip** (hover in and out, yoyo) returns to its start value and can't be fitted as one piece. Sample each direction separately.
- If the data is jittery (smooth scroll, subpixel noise) and the verdict comes back as `custom` or a strange bezier, pass a noise floor as the third argument, in normalized units: `__fit(rows, undefined, 0.01)`.

**Derive from the results:**
- Duration and easing per property (the fit tells you if it's a standard ease, a cubic-bezier or "custom/spring").
- **Stagger:** difference between start times in item order. Work out the pattern (every N ms, from start, center, end, edges, random).
- Which property changes first and last (order of operations).
- Overshoot above 1.0 means back, elastic or spring easing.
- Save curves to `motion/<id>/curves/ref-*.json`.

**Interaction-driven** (hover, drag, cursor follow): trigger with the browser agent's real pointer actions while the sampler runs. For drag or inertia, sample the release and note the settle time and any overshoot. For cursor follow, move the pointer in a fixed path and sample the lag between pointer and element.

### Layer 4: Look

- Slow time down so screenshots can catch the motion:

```js
if (window.gsap) gsap.globalTimeline.timeScale(0.1);
document.getAnimations().forEach(a => a.updatePlaybackRate(0.1));
```

  Trigger the animation, take screenshots every 300 to 500 ms of real time, then restore with `timeScale(1)` and `updatePlaybackRate(1)`.
- For scroll-scrubbed animations, step the scroll to progress 0, 0.25, 0.5, 0.75 and 1 and screenshot each.
- Save frames in `motion/<id>/frames/`. For each frame write one sentence about what you see: path of motion, overlap, depth cues (scale, blur, shadow), what leads and what follows. These sentences go into the spec, because they are what lets an agent understand the feel.

### Snippet B: Sampler

```js
// === SAMPLER ===
window.__motion = {
  read(el, t0) {
    const cs = getComputedStyle(el);
    const m = cs.transform && cs.transform !== 'none' ? new DOMMatrix(cs.transform) : new DOMMatrix();
    const r = el.getBoundingClientRect();
    return { t: Math.round(performance.now() - t0), x: m.m41, y: m.m42, z: m.m43,
      sx: Math.hypot(m.a, m.b), sy: Math.hypot(m.c, m.d), rot: Math.atan2(m.b, m.a) * 180 / Math.PI,
      o: +cs.opacity, clip: cs.clipPath, filter: cs.filter, rx: r.x, ry: r.y, rw: r.width, rh: r.height };
  },
  // Call this FIRST, then trigger the animation. Returns one row per frame.
  time(sel, ms = 3000, idx = 0) {
    return new Promise(res => {
      const el = document.querySelectorAll(sel)[idx];
      if (!el) return res(null);
      const rows = [], t0 = performance.now();
      const tick = () => {
        rows.push(this.read(el, t0));
        performance.now() - t0 < ms ? requestAnimationFrame(tick) : res(rows);
      };
      tick();
    });
  },
  // Steps the page scroll from `from` to `to` (px) and records the element at each step. t = step index.
  async scroll(sel, from, to, steps = 40, idx = 0, settle = 120) {
    const el = document.querySelectorAll(sel)[idx];
    if (!el) return null;
    const rows = [], t0 = performance.now();
    for (let i = 0; i <= steps; i++) {
      window.scrollTo({ top: from + (to - from) * i / steps, behavior: 'instant' });
      await new Promise(r => setTimeout(r, settle));
      const row = this.read(el, t0); row.t = i; row.y_scroll = Math.round(window.scrollY);
      rows.push(row);
    }
    return rows;
  },
};
```

### Snippet C: Fit (easing, duration, stagger)

```js
// === FIT ===
window.__fit = (() => {
  const fam = {
    sine: t => Math.sin(t * Math.PI / 2),
    power1: t => 1 - (1 - t) ** 2, power2: t => 1 - (1 - t) ** 3,
    power3: t => 1 - (1 - t) ** 4, power4: t => 1 - (1 - t) ** 5,
    expo: t => t >= 1 ? 1 : 1 - 2 ** (-10 * t),
    circ: t => Math.sqrt(1 - (t - 1) ** 2),
    back: t => { const s = 1.70158; return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2; },
  };
  const table = { linear: t => t };
  for (const [n, o] of Object.entries(fam)) {
    table[n + '.out'] = o;
    table[n + '.in'] = t => 1 - o(1 - t);
    table[n + '.inOut'] = t => t < 0.5 ? (1 - o(1 - 2 * t)) / 2 : (1 + o(2 * t - 1)) / 2;
  }
  const bez = (x1, y1, x2, y2) => t => {
    let lo = 0, hi = 1, s = t;
    for (let i = 0; i < 18; i++) {
      s = (lo + hi) / 2;
      const x = 3 * (1 - s) ** 2 * s * x1 + 3 * (1 - s) * s * s * x2 + s ** 3;
      x < t ? lo = s : hi = s;
    }
    return 3 * (1 - s) ** 2 * s * y1 + 3 * (1 - s) * s * s * y2 + s ** 3;
  };
  const thr = { x: 2, y: 2, sx: 0.02, sy: 0.02, rot: 1, o: 0.05 };
  const pick = rows => Object.keys(thr).map(k => {
    const v = rows.map(r => r[k]);
    return { k, score: (Math.max(...v) - Math.min(...v)) / thr[k] };
  }).sort((a, b) => b.score - a.score)[0].k;
  const rng = (a, b, d) => { const o = []; for (let v = a; v <= b + 1e-9; v += d) o.push(v); return o; };
  // Progress p runs 0 (first sample) to 1 (last sample). Finds when motion is first visible and a minimum duration.
  const prep = (rows, prop, epsIn) => {
    const v = rows.map(r => r[prop]), a = v[0], b = v[v.length - 1], range = b - a;
    if (Math.abs(range) < 1e-6) return null;
    const p = v.map(x => (x - a) / range), tr = rows.map(r => r.t);
    if (Math.max(...p.map(Math.abs)) > 3) return null;   // round trip or runaway values
    const sd = q => { const m = q.reduce((u, x) => u + x, 0) / q.length; return Math.sqrt(q.reduce((u, x) => u + (x - m) ** 2, 0) / q.length); };
    const tight = Math.min(0.002, 0.03 * (thr[prop] || 1) / Math.abs(range));
    const m = Math.min(8, Math.floor(p.length / 4));
    const eps = epsIn || Math.max(tight, 4 * Math.min(sd(p.slice(0, m)), sd(p.slice(-m))));   // noise floor from the flatter end, or the caller's override
    const first = p.findIndex((x, i) => Math.abs(x) > eps && i + 1 < p.length && Math.abs(p[i + 1]) > eps);
    if (first < 0) return null;
    let last = p.length - 1;
    while (last > 0 && Math.abs(p[last] - 1) < eps) last--;
    const t0 = tr[Math.max(0, first - 1)];
    const dMin = Math.max(tr[Math.min(p.length - 1, last + 1)] - t0, 1);
    const idx = [];
    for (let i = 0; i < p.length; i++) { const T = tr[i] - t0; if (T >= -0.3 * dMin && T <= 2.2 * dMin) idx.push(i); }
    const step = Math.max(1, Math.ceil(idx.length / 90)), use = idx.filter((_, j) => j % step === 0);
    return { p, tr, t0, dMin, from: a, to: b, P: use.map(i => p[i]), T: use.map(i => tr[i] - t0) };
  };
  // s = how much earlier (or, if negative, later) than the last flat frame the easing really starts. Ease-in curves start invisibly.
  const err = (n, fn, D, s) => {
    let sum = 0;
    for (let i = 0; i < n.P.length; i++) {
      const u = (n.T[i] + s) / D, m = u <= 0 ? 0 : u >= 1 ? 1 : fn(u);
      sum += (n.P[i] - m) ** 2;
    }
    return Math.sqrt(sum / n.P.length);
  };
  const FULL_K = rng(0.9, 1.9, 0.025), FULL_S = rng(-0.06, 0.24, 0.02);
  const fitShape = (n, fn, ks = FULL_K, ss = FULL_S) => {
    let best = { sc: Infinity, e: Infinity, D: n.dMin, s: 0, k: 1, sf: 0 };
    for (const sf of ss) for (const k of ks) {
      const s = n.dMin * sf, D = n.dMin * k + s, e = err(n, fn, D, s), sc = e + 0.02 * Math.abs(sf);
      if (sc < best.sc) best = { sc, e, D, s, k, sf };
    }
    return best;
  };
  const fitBezier = n => {
    let best = { sc: Infinity, e: Infinity, b: [0.5, 0, 0.5, 1] };
    for (let x1 = 0; x1 <= 1.0001; x1 += 0.25) for (let x2 = 0; x2 <= 1.0001; x2 += 0.25)
      for (let y1 = -0.6; y1 <= 1.6; y1 += 0.3) for (let y2 = -0.6; y2 <= 1.6; y2 += 0.3) {
        const r = fitShape(n, bez(x1, y1, x2, y2), [1.0, 1.25], [0, 0.08]);
        if (r.sc < best.sc) best = { ...r, b: [x1, y1, x2, y2] };
      }
    const [cx1, cy1, cx2, cy2] = best.b;
    const ks = rng(Math.max(0.9, best.k - 0.1), best.k + 0.1, 0.1), ss = rng(best.sf - 0.04, best.sf + 0.04, 0.02);
    let c = { ...best };
    for (let dx1 = -0.1; dx1 <= 0.1001; dx1 += 0.05) for (let dx2 = -0.1; dx2 <= 0.1001; dx2 += 0.05)
      for (let dy1 = -0.2; dy1 <= 0.2001; dy1 += 0.1) for (let dy2 = -0.2; dy2 <= 0.2001; dy2 += 0.1) {
        const b = [cx1 + dx1, cy1 + dy1, cx2 + dx2, cy2 + dy2];
        if (b[0] < 0 || b[0] > 1 || b[2] < 0 || b[2] > 1) continue;
        const r = fitShape(n, bez(...b), ks, ss);
        if (r.sc < c.sc) c = { ...r, b };
      }
    const fin = fitShape(n, bez(...c.b));
    return { e: fin.e, D: fin.D, s: fin.s, bezier: c.b.map(v => +v.toFixed(2)) };
  };
  const at = (n, t) => {
    let j = 0; while (j < n.tr.length - 2 && n.tr[j + 1] < t) j++;
    const ta = n.tr[j], tb = n.tr[j + 1], f = tb > ta ? Math.min(1, Math.max(0, (t - ta) / (tb - ta))) : 0;
    return n.p[j] + (n.p[j + 1] - n.p[j]) * f;
  };
  const fit = (rows, prop, eps) => {
    if (!rows || rows.length < 4) return { error: 'not enough samples' };
    prop = prop || pick(rows);
    const n = prep(rows, prop, eps);
    if (!n) return { error: 'no motion on ' + prop + ' (sample long enough to include the end; round trips return to the start value)' };
    const named = Object.entries(table).map(([name, fn]) => ({ name, ...fitShape(n, fn) })).sort((a, b) => a.sc - b.sc);
    const top = named[0];
    const bz = top.e >= 0.005 ? fitBezier(n) : null;
    const overshoot = +Math.max(...n.p).toFixed(3);
    const useBez = !!bz && bz.e < 0.02 && (top.e >= 0.02 || bz.e < top.e * 0.5);
    const pk = useBez ? bz : top, D = pk.D, t00 = n.t0 - pk.s;
    const verdict = useBez ? 'cubic-bezier(' + bz.bezier.join(',') + ')'
      : top.e < 0.02 ? top.name
      : overshoot > 1.05 ? 'spring or elastic (store the curve)' : 'custom (store the curve)';
    const curve = []; for (let k = 0; k <= 40; k++) curve.push(+at(n, t00 + D * k / 40).toFixed(3));
    return { prop, from: +n.from.toFixed(3), to: +n.to.toFixed(3), startMs: Math.round(t00), durationMs: Math.round(D),
      verdict, bestNamed: named.slice(0, 3).map(x => ({ name: x.name, rmse: +x.e.toFixed(4) })),
      cubicBezier: bz ? { rmse: +bz.e.toFixed(4), bezier: bz.bezier } : null, overshoot, curve };
  };
  // first visible movement of each series (use the differences between items to read the stagger)
  fit.starts = (series, prop, eps) => series.map(rows => {
    if (!rows) return null;
    const n = prep(rows, prop || pick(rows), eps);
    return n ? Math.round(n.t0) : null;
  });
  // compare two 41-point curves from fit() results, e.g. reference vs rebuild
  fit.compare = (a, b) => {
    const n = Math.min(a.length, b.length); let sum = 0, mx = 0;
    for (let i = 0; i < n; i++) { const d = a[i] - b[i]; sum += d * d; mx = Math.max(mx, Math.abs(d)); }
    return { rmse: +Math.sqrt(sum / n).toFixed(4), maxDiff: +mx.toFixed(3) };
  };
  fit.table = table;
  return fit;
})();
```

How to read a result:
- `bestNamed[0].rmse` below about 0.02 is a good match. Between 0.02 and 0.05 is "close; confirm visually". Above that the verdict falls back to a cubic-bezier, or to `custom` or `spring`.
- Neighbouring eases (power2, power3, power4, expo) are visually near-identical. If several names in `bestNamed` are within about 0.003 of each other, any of them is fine. Phase 5 decides.
- `startMs` and the stagger readings are only accurate to one frame (about 17 ms). The start of an ease-in is the least reliable number, because the motion is invisible at first.
- `cubicBezier` is `null` when a named ease already matched exactly. The fit takes a fraction of a second normally and a second or two when it runs the cubic-bezier search.
- When the verdict is a spring, custom ease or elastic, keep the 41-point `curve` in the spec and reproduce it with a custom ease (for example GSAP CustomEase) or a spring with tuned stiffness and damping, then tune it in Phase 5.
- `__fit.compare(curveA, curveB)` returns `{ rmse, maxDiff }` for two fitted curves. Phase 5 uses it.

## Phase 3: Write the motion spec

Create `motion/<id>.spec.md` and `motion/<id>.json` in exactly this structure. Label every parameter `measured`, `inferred` or `guessed`.

```
# Motion Spec: <id>
SOURCE: [URL] | SECTION: [name] | CAPTURED: [date] | TRIGGER: [load | scroll-scrub | scroll-toggle | hover | click | drag | cursor | loop]

## 1. What the visitor sees (3 to 6 plain sentences)
Describe it like you would to a developer on the phone: what starts where, what leads, what follows, what it feels like.

## 2. Anatomy
- Wrapper(s): role, overflow, perspective, pin
- Items: count, size relative to viewport, spacing, z-order
- Skeleton (text and media stripped): [minimal HTML]

## 3. States
| Element | Property | Initial | Final | Confidence |

## 4. Timeline
| # | Target | Property | From | To | Start (s) | Duration (s) | Ease | Stagger | Confidence |
(For custom curves: reference the stored 41-point curve file.)

## 5. Trigger and scroll config
- start / end (and resolved px), scrub (true or smoothing number), pin, pinSpacing, snap, toggleActions, once
- Smooth scroll: library and settings

## 6. Interaction and feel
- Hover / drag / cursor behavior, inertia or spring settings, return easing

## 7. Responsive and reduced motion
- Breakpoints and what changes, reduced-motion behavior observed

## 8. Dependencies
- Core library, plugins (ScrollTrigger, Flip, SplitText, Draggable, Observer, CustomEase), smooth scroll

## 9. Evidence
- Frames (paths with one-sentence descriptions), sampled curves (paths), fit results with rmse

## 10. Gotchas
- Flash of unstyled content, will-change, font loading before measurement, refresh calls, perspective/overflow requirements

## 11. Low confidence or not captured

## 12. Never copy
- List what is proprietary: their text, images, icons, fonts, markup, source code
```

Append one line to `motion/INDEX.md`: id, source URL, trigger, library, tags (e.g. `cards`, `scroll`, `stagger`).

## Phase 4: Sandbox rebuild

Create `motion/<id>/demo.html`:
- Placeholder boxes only (numbered gray rectangles), the same item count, structure and relative sizes as the spec.
- Use the same library and plugins from a CDN, with the spec's parameters.
- Same trigger type, and a page tall enough to reproduce scroll ranges.
- Add `data-motion` hooks and put the animation code in a clearly separated `initMotion()` function.

Build from the spec, not from memory of their code.

## Phase 5: Verify by measurement

Open `demo.html` in the browser at the **same viewport size** as the reference capture. Run the **same sampler and fit** on the same kind of elements and the same trigger, and save curves as `motion/<id>/curves/demo-*.json`. Compare the fitted curves directly with `__fit.compare(refFit.curve, demoFit.curve)` (load the reference curve from its saved file, or paste it in). Fill `motion/<id>/verify.md`:

| Check | Reference | Rebuild | Tolerance | Pass |
|---|---|---|---|---|
| Duration per item | | | within 10% | |
| Stagger step | | | within 30 ms (frame quantization is about 17 ms) | |
| End values (x, y, scale, opacity) | | | within 2% | |
| Curve RMSE vs reference curve (`__fit.compare`) | | | RMSE below 0.02, max difference below 0.06 | |
| Start order | | | identical | |
| Frame comparison (slow-motion frames side by side) | | | looks the same in motion path | |

If a check fails, adjust the parameter you suspect, re-measure, and log the change. Maximum 4 loops. If it still doesn't match, say exactly what differs and why (for example: a paid plugin's internal easing, a shader, a value set in a callback).

## Phase 6: Integrate into the user's project

1. **Map** the spec's items and wrapper to the user's real elements. Add `data-motion="<id>"` to the wrapper and `data-motion-item` to the items. Use the **user's own content and assets**.
2. **Write** `motion/<id>.js` exporting `init()` and `destroy()`. Use only the libraries the spec needs, via the project's existing setup (CDN or package manager).
3. **Prevent flashes:** set initial states in CSS (or hide until JS has measured) so items don't jump on load.
4. **Responsive:** use `gsap.matchMedia()` (or the equivalent) for breakpoint differences from the spec. Express distances in viewport-relative units where the reference did, not fixed pixels.
5. **Reduced motion:** under `prefers-reduced-motion: reduce`, show the final state or a simple fade.
6. **Scroll integration:** if the project uses Lenis with ScrollTrigger, connect them (`lenis.on('scroll', ScrollTrigger.update)`, drive Lenis from `gsap.ticker`, `gsap.ticker.lagSmoothing(0)`), and call `ScrollTrigger.refresh()` after fonts and images load.
7. **Performance:** animate `transform` and `opacity` where possible, apply `will-change` only while animating, avoid layout reads inside tweens, kill tweens and triggers in `destroy()`.
8. **Adapt, don't clone.** Change the visual treatment to fit the user's design (content, color, shape, sizing). If the effect is the reference site's unmistakable signature, also change at least one mechanic parameter (direction, stagger origin or timing scale by 15 to 30 percent).

## Phase 7: Final checks

- Preview the project at about 1440px and about 390px. Check the console for errors.
- Re-run the sampler on the **integrated** element and compare against the reference curve. Differences caused by the user's different layout are fine; unexplained ones are not.
- Check touch devices (if the effect uses hover, provide a sensible touch alternative).
- Confirm nothing from the reference leaked in (text, images, class names, source).

## Phase 8: Delivery

Report in under 120 words:
1. What was captured (one sentence) and the reference, credited.
2. Where it lives in the project and how to tweak it (`motion/<id>.js`, the spec).
3. The verification result (pass or what differs).
4. Anything low confidence.
5. One offer: capture another animation from the same site or add this one to other sections.

## Failure modes and fixes

| Problem | What to do |
|---|---|
| `window.gsap` is undefined | GSAP is bundled. Use `gsapTouched`, the saved JS text and sampling. Mark parameters `inferred`. |
| Animation only exists while running | Run Snippet A again while it plays or right after triggering. |
| Elements are re-created on scroll (virtual lists) | Sample by CSS path again after each scroll step, and use `idx` carefully. |
| Animation is in an iframe or shadow DOM | Open the iframe URL directly, or query through `shadowRoot` in the snippet. |
| Canvas or WebGL | Frames plus description only. Confidence `guessed`. Rebuild with a comparable library and tune by eye. |
| Smooth-scroll lag makes scroll samples noisy | Increase `settle`, or pause smooth scroll in the sandbox when comparing. |
| Site blocks the console or detects devtools | Don't work around it. Fall back to frames and saved page text, or pick another reference. |
| Verification keeps failing on easing | Use the stored 41-point curve with a custom ease or a spring, and tune stiffness and damping. |
