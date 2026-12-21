'use client';

import React, {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type ReactNode,
} from 'react';

export type PixelCardVariant = 'default' | 'blue' | 'yellow' | 'pink' | 'ruby';
export type PixelCardShape = 'square' | 'circle' | 'diamond';
export type PixelCardOrigin = 'center' | 'pointer';
export type PixelCardTrigger = 'hover' | 'click' | 'always';
export type PixelCardTone = 'dark' | 'light';

export interface PixelCardProps {
  variant?: PixelCardVariant;
  colors?: string | string[];
  gap?: number;
  speed?: number;
  pixelSize?: number;
  shape?: PixelCardShape;
  origin?: PixelCardOrigin;
  revealDuration?: number;
  spotlight?: number;
  glow?: number;
  glowColor?: string;
  opacity?: number;
  fade?: number;
  trigger?: PixelCardTrigger;
  clickPulse?: boolean;
  intro?: boolean;
  introDelay?: number;
  noFocus?: boolean;
  theme?: PixelCardTone;
  radius?: number;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

interface VariantPreset {
  gap: number;
  speed: number;
  colors: Record<PixelCardTone, string[]>;
  glow: Record<PixelCardTone, string>;
  noFocus: boolean;
}

const PRESETS: Record<PixelCardVariant, VariantPreset> = {
  default: {
    gap: 5,
    speed: 35,
    colors: {
      dark: ['#f8fafc', '#e2e8f0', '#94a3b8'],
      light: ['#18181b', '#52525b', '#a1a1aa'],
    },
    glow: { dark: '#cbd5e1', light: '#71717a' },
    noFocus: false,
  },
  blue: {
    gap: 8,
    speed: 28,
    colors: {
      dark: ['#e0f2fe', '#7dd3fc', '#0ea5e9'],
      light: ['#0c4a6e', '#0369a1', '#0284c7'],
    },
    glow: { dark: '#0ea5e9', light: '#0284c7' },
    noFocus: false,
  },
  yellow: {
    gap: 4,
    speed: 24,
    colors: {
      dark: ['#fef08a', '#fde047', '#eab308'],
      light: ['#713f12', '#a16207', '#ca8a04'],
    },
    glow: { dark: '#eab308', light: '#ca8a04' },
    noFocus: false,
  },
  pink: {
    gap: 6,
    speed: 65,
    colors: {
      dark: ['#fecdd3', '#fda4af', '#e11d48'],
      light: ['#881337', '#be123c', '#e11d48'],
    },
    glow: { dark: '#e11d48', light: '#be123c' },
    noFocus: true,
  },
  ruby: {
    gap: 6,
    speed: 44,
    colors: {
      dark: ['#fff1f2', '#fda4af', '#fb7185', '#be123c'],
      light: ['#be123c', '#e11d48', '#fda4af'],
    },
    glow: { dark: '#e11d48', light: '#be123c' },
    noFocus: true,
  },
};

const clampVal = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

const smoothCurve = (edge0: number, edge1: number, v: number) => {
  const t = clampVal((v - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const overshoot = (t: number) => {
  const c = 1.85;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

function parseColorList(input: string | string[] | undefined): string[] {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : input.split(',');
  return raw.map((c) => c.trim()).filter(Boolean);
}

function hexOrCssToRgb(color: string): [number, number, number] {
  if (typeof document === 'undefined') return [225, 29, 72];
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  const pCtx = probe.getContext('2d', { willReadFrequently: true });
  if (!pCtx) return [225, 29, 72];
  pCtx.fillStyle = '#e11d48';
  pCtx.fillStyle = color;
  pCtx.fillRect(0, 0, 1, 1);
  const data = pCtx.getImageData(0, 0, 1, 1).data;
  return [data[0], data[1], data[2]];
}

interface RippleWave {
  x: number;
  y: number;
  radius: number;
  power: number;
}

interface RuntimePixelConfig {
  colors: string[];
  gap: number;
  speed: number;
  pixelSize: number;
  shapeIndex: number;
  origin: PixelCardOrigin;
  revealDuration: number;
  spotlight: number;
  glow: number;
  glowRgb: [number, number, number];
  opacity: number;
  fade: number;
  trigger: PixelCardTrigger;
  clickPulse: boolean;
  intro: boolean;
  introDelay: number;
}

const SHAPE_MAP: Record<PixelCardShape, number> = {
  square: 0,
  circle: 1,
  diamond: 2,
};

const SURFACE_CLASSES: Record<PixelCardTone, string> = {
  dark: 'bg-[linear-gradient(180deg,#1a060d_0%,#0f0307_100%)] shadow-[0_24px_48px_-24px_rgba(0,0,0,0.85),0_8px_18px_-10px_rgba(0,0,0,0.6)]',
  light:
    'bg-[linear-gradient(180deg,#ffffff_0%,#faf3f3_100%)] shadow-[0_20px_44px_-26px_rgba(38,9,18,0.22),0_8px_18px_-12px_rgba(38,9,18,0.12)]',
};

const RIM_CLASSES: Record<PixelCardTone, string> = {
  dark: 'pointer-events-none absolute inset-0 z-[2] rounded-[inherit] transition-shadow duration-[260ms] shadow-[inset_0_0_0_1px_rgba(253,164,175,0.14),inset_0_1px_0_rgba(255,255,255,0.08)] group-data-[active]:shadow-[inset_0_0_0_1px_rgba(251,113,133,0.34),inset_0_1px_0_rgba(255,255,255,0.12)]',
  light:
    'pointer-events-none absolute inset-0 z-[2] rounded-[inherit] transition-shadow duration-[260ms] shadow-[inset_0_0_0_1px_rgba(190,18,60,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] group-data-[active]:shadow-[inset_0_0_0_1px_rgba(190,18,60,0.3),inset_0_1px_0_rgba(255,255,255,1)]',
};

export default function PixelCard({
  variant = 'default',
  colors,
  gap,
  speed,
  pixelSize = 2,
  shape = 'square',
  origin = 'pointer',
  revealDuration = 580,
  spotlight = 0.52,
  glow = 0.48,
  glowColor,
  opacity = 0.9,
  fade = 0.15,
  trigger = 'hover',
  clickPulse = true,
  intro = true,
  introDelay = 0,
  noFocus,
  theme = 'dark',
  radius = 24,
  className = '',
  style,
  children,
}: PixelCardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const configRef = useRef<RuntimePixelConfig>(null as unknown as RuntimePixelConfig);
  const controlsRef = useRef<{
    onFocus: (e: FocusEvent<HTMLDivElement>) => void;
    onBlur: (e: FocusEvent<HTMLDivElement>) => void;
    syncMode: () => void;
    wakeLoop: () => void;
  } | null>(null);
  const [active, setActive] = useState(false);

  const tone: PixelCardTone = theme === 'light' ? 'light' : 'dark';
  const preset = PRESETS[variant] || PRESETS.default;
  const customColors = parseColorList(colors);
  const disableFocus = noFocus ?? preset.noFocus;

  configRef.current = {
    colors: customColors.length ? customColors : preset.colors[tone],
    gap: Math.max(3, Number(gap ?? preset.gap) || preset.gap),
    speed: clampVal(Number(speed ?? preset.speed) || 0, 0, 100),
    pixelSize: Math.max(0.5, pixelSize),
    shapeIndex: SHAPE_MAP[shape] ?? 0,
    origin,
    revealDuration: Math.max(60, revealDuration),
    spotlight: clampVal(spotlight, 0, 1),
    glow: clampVal(glow, 0, 1),
    glowRgb: hexOrCssToRgb(glowColor || preset.glow[tone]),
    opacity: clampVal(opacity, 0, 1),
    fade: clampVal(fade, 0, 1),
    trigger,
    clickPulse,
    intro,
    introDelay: Math.max(0, introDelay),
  };

  useEffect(() => {
    const container = rootRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const sim = {
      alive: true,
      raf: 0,
      lastTime: 0,
      elapsed: 0,
      visible: true,
      width: 0,
      height: 0,
      dpr: 1,
      cacheKey: '',
      count: 0,
      px: new Float32Array(0),
      py: new Float32Array(0),
      colorIdx: new Uint8Array(0),
      baseSize: new Float32Array(0),
      phase: new Float32Array(0),
      rate: new Float32Array(0),
      jitter: new Float32Array(0),
      presence: new Float32Array(0),
      delay: new Float32Array(0),
      edgeMask: new Float32Array(0),
      maskKey: '',
      mode: '' as PixelCardTrigger | '',
      active: false,
      toggledAt: 0,
      originX: 0,
      originY: 0,
      maxDist: 1,
      pointerX: 0,
      pointerY: 0,
      spotX: 0,
      spotY: 0,
      spotVX: 0,
      spotVY: 0,
      spotPower: 0,
      hovering: false,
      ripples: [] as RippleWave[],
      dt: 1 / 60,
      releaseAt: -1,
      introAt: -1,
    };

    const scheduleSweep = () => {
      const cfg = configRef.current;
      const span = cfg.revealDuration / 1000;
      let maxD = 1;
      for (let i = 0; i < sim.count; i++) {
        maxD = Math.max(maxD, Math.hypot(sim.px[i] - sim.originX, sim.py[i] - sim.originY));
      }
      sim.maxDist = maxD;
      for (let i = 0; i < sim.count; i++) {
        const normD = Math.hypot(sim.px[i] - sim.originX, sim.py[i] - sim.originY) / maxD;
        sim.delay[i] = sim.active
          ? normD * span * 0.8 + sim.jitter[i] * span * 0.2
          : (1 - normD) * span * 0.45 + sim.jitter[i] * span * 0.1;
      }
    };

    const rebuildGrid = () => {
      const cfg = configRef.current;
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const key = `${width}|${height}|${dpr}|${cfg.gap}|${cfg.pixelSize}|${cfg.colors.join(',')}`;
      if (key === sim.cacheKey) return;

      sim.cacheKey = key;
      sim.width = width;
      sim.height = height;
      sim.dpr = dpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);

      const cols = Math.floor((width - 1) / cfg.gap) + 1;
      const rows = Math.floor((height - 1) / cfg.gap) + 1;
      const offX = (width - (cols - 1) * cfg.gap) / 2;
      const offY = (height - (rows - 1) * cfg.gap) / 2;
      const total = cols * rows;
      const prevPresence = sim.presence;

      sim.count = total;
      sim.px = new Float32Array(total);
      sim.py = new Float32Array(total);
      sim.colorIdx = new Uint8Array(total);
      sim.baseSize = new Float32Array(total);
      sim.phase = new Float32Array(total);
      sim.rate = new Float32Array(total);
      sim.jitter = new Float32Array(total);
      sim.presence = new Float32Array(total);
      sim.delay = new Float32Array(total);

      let idx = 0;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          sim.px[idx] = offX + c * cfg.gap;
          sim.py[idx] = offY + r * cfg.gap;
          sim.colorIdx[idx] = Math.floor(Math.random() * cfg.colors.length);
          sim.baseSize[idx] = cfg.pixelSize * (0.3 + Math.random() * 0.7);
          sim.phase[idx] = Math.random() * Math.PI * 2;
          sim.rate[idx] = 0.55 + Math.random() * 0.9;
          sim.jitter[idx] = Math.random();
          if (prevPresence.length) {
            sim.presence[idx] = prevPresence[Math.min(idx, prevPresence.length - 1)];
          }
          idx++;
        }
      }
      sim.maxDist = Math.hypot(width, height);
      scheduleSweep();
    };

    const wakeLoop = () => {
      if (!sim.raf && sim.alive && sim.visible) {
        sim.raf = requestAnimationFrame(tick);
      }
    };

    const setActiveState = (next: boolean, x?: number, y?: number) => {
      if (sim.active === next) return;
      const cfg = configRef.current;
      sim.active = next;
      sim.toggledAt = sim.elapsed;
      if (next) {
        const fromPointer = cfg.origin === 'pointer' && x !== undefined && y !== undefined;
        sim.originX = fromPointer ? x : sim.width / 2;
        sim.originY = fromPointer ? y : sim.height / 2;
      }
      scheduleSweep();
      setActive(next);
      wakeLoop();
    };

    const renderPixels = () => {
      const cfg = configRef.current;
      const { width, height, dpr } = sim;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const mKey = `${sim.count}|${width}|${height}|${cfg.fade}`;
      if (sim.maskKey !== mKey) {
        sim.maskKey = mKey;
        sim.edgeMask = new Float32Array(sim.count);
        const near = Math.min(width, height) * 0.05;
        const far = Math.min(width, height) * 0.42;
        for (let i = 0; i < sim.count; i++) {
          const edge = Math.min(sim.px[i], width - sim.px[i], sim.py[i], height - sim.py[i]);
          const t = clampVal((edge - near) / (far - near), 0, 1);
          sim.edgeMask[i] = 1 - cfg.fade * t * t * t * (t * (t * 6 - 15) + 10);
        }
      }

      let sumPresence = 0;
      const dtSinceToggle = sim.elapsed - sim.toggledAt;
      const enterRate = sim.dt / 0.26;
      const exitRate = sim.dt / 0.22;

      for (let i = 0; i < sim.count; i++) {
        const cur = sim.presence[i];
        const ready = dtSinceToggle >= sim.delay[i] || reduceMotion;
        const target = sim.active ? (ready ? 1 : 0) : ready ? 0 : cur;
        if (reduceMotion) sim.presence[i] = target;
        else if (target > cur) sim.presence[i] = Math.min(1, cur + enterRate);
        else if (target < cur) sim.presence[i] = Math.max(0, cur - exitRate);
        sumPresence += sim.presence[i];
      }

      const avgPresence = sim.count ? sumPresence / sim.count : 0;
      if (cfg.glow > 0 && avgPresence > 0.002) {
        const [r, g, b] = cfg.glowRgb;
        const cx = sim.spotPower > 0.01 ? sim.spotX : sim.originX;
        const cy = sim.spotPower > 0.01 ? sim.spotY : sim.originY;
        const reach = Math.max(width, height) * 0.85;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
        const strength = cfg.glow * cfg.opacity * 0.3 * Math.min(1, avgPresence * 1.4);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${strength})`);
        grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${strength * 0.35})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      const spotRadius = Math.min(width, height) * 0.38 + 30;
      const spotAmp = cfg.spotlight * sim.spotPower;
      const twinkleOn = !reduceMotion && cfg.speed > 0;
      const freq = (cfg.speed / 35) * 1.35;

      for (let c = 0; c < cfg.colors.length; c++) {
        ctx.fillStyle = cfg.colors[c];
        for (let i = 0; i < sim.count; i++) {
          if (sim.colorIdx[i] !== c) continue;
          const p = sim.presence[i];
          if (p <= 0.002) continue;

          const x = sim.px[i];
          const y = sim.py[i];
          let sz = sim.baseSize[i];
          let alpha = 0.45 + p * 0.38;

          if (twinkleOn) {
            const w = Math.sin(sim.phase[i] + sim.elapsed * freq * sim.rate[i]);
            sz *= 0.62 + 0.38 * w;
            alpha += 0.12 * w + (sim.jitter[i] > 0.92 ? 0.32 * Math.max(0, w) : 0);
          }

          sz *= overshoot(p);
          const surge = p < 1 && sim.active ? Math.sin(p * Math.PI) : 0;
          sz *= 1 + surge * 0.85;
          alpha += surge * 0.55;

          if (spotAmp > 0.001) {
            const prox = smoothCurve(spotRadius, 0, Math.hypot(x - sim.spotX, y - sim.spotY));
            sz *= 1 + spotAmp * prox * prox * 2.2;
            alpha += spotAmp * prox * 0.42;
          }

          alpha = Math.min(1, alpha) * sim.edgeMask[i] * cfg.opacity;
          if (alpha <= 0.004) continue;

          for (let rIdx = 0; rIdx < sim.ripples.length; rIdx++) {
            const rp = sim.ripples[rIdx];
            const band = (Math.hypot(x - rp.x, y - rp.y) - rp.radius) / 26;
            const ring = Math.exp(-band * band) * rp.power;
            sz *= 1 + ring * 1.35;
            alpha = Math.min(1, alpha + ring * 0.5);
          }

          if (sz <= 0.05) continue;
          ctx.globalAlpha = alpha;
          if (cfg.shapeIndex === 1) {
            ctx.beginPath();
            ctx.arc(x, y, sz * 0.5, 0, Math.PI * 2);
            ctx.fill();
          } else if (cfg.shapeIndex === 2) {
            const h = sz * 0.62;
            ctx.beginPath();
            ctx.moveTo(x, y - h);
            ctx.lineTo(x + h, y);
            ctx.lineTo(x, y + h);
            ctx.lineTo(x - h, y);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillRect(x - sz * 0.5, y - sz * 0.5, sz, sz);
          }
        }
      }

      ctx.globalAlpha = 1;
      return sumPresence;
    };

    const tick = (now: number) => {
      sim.raf = 0;
      if (!sim.alive) return;
      const cfg = configRef.current;
      const dt = sim.lastTime ? Math.min(0.05, (now - sim.lastTime) / 1000) : 1 / 60;
      sim.lastTime = now;
      sim.dt = dt;
      sim.elapsed += dt;

      rebuildGrid();

      if (sim.introAt >= 0 && sim.elapsed >= sim.introAt) {
        sim.introAt = -1;
        if (!sim.active) {
          setActiveState(true);
          if (sim.mode !== 'always') {
            sim.releaseAt = sim.elapsed + cfg.revealDuration / 1000 + 0.65;
          }
        }
      }

      if (sim.releaseAt >= 0 && sim.elapsed >= sim.releaseAt && !sim.hovering && sim.mode !== 'always') {
        sim.releaseAt = -1;
        setActiveState(false);
      }

      const wantSpot = sim.hovering && !reduceMotion ? 1 : 0;
      sim.spotPower += (wantSpot - sim.spotPower) * (1 - Math.exp(-(wantSpot ? 6 : 3) * dt));
      const stiff = 120;
      const damp = 2 * Math.sqrt(stiff) * 0.9;
      sim.spotVX += (stiff * (sim.pointerX - sim.spotX) - damp * sim.spotVX) * dt;
      sim.spotVY += (stiff * (sim.pointerY - sim.spotY) - damp * sim.spotVY) * dt;
      sim.spotX += sim.spotVX * dt;
      sim.spotY += sim.spotVY * dt;

      const waveSpeed = sim.maxDist / Math.max(0.35, (cfg.revealDuration / 1000) * 0.9);
      sim.ripples = sim.ripples.filter((rp) => {
        rp.radius += waveSpeed * dt;
        rp.power = Math.max(0, 1 - rp.radius / (sim.maxDist + 40));
        return rp.power > 0;
      });

      const sumP = renderPixels();
      const stillRunning =
        sim.active ||
        sim.introAt >= 0 ||
        sumP > 0 ||
        sim.ripples.length > 0 ||
        sim.spotPower > 0.002 ||
        Math.abs(sim.spotVX) + Math.abs(sim.spotVY) > 0.5;

      if (stillRunning && sim.visible) {
        sim.raf = requestAnimationFrame(tick);
      } else {
        sim.lastTime = 0;
      }
    };

    const toLocal = (ev: PointerEvent): [number, number] => {
      const rect = container.getBoundingClientRect();
      return [ev.clientX - rect.left, ev.clientY - rect.top];
    };

    const onEnter = (ev: PointerEvent) => {
      const [x, y] = toLocal(ev);
      sim.hovering = ev.pointerType !== 'touch';
      sim.pointerX = x;
      sim.pointerY = y;
      if (sim.spotPower < 0.01) {
        sim.spotX = x;
        sim.spotY = y;
        sim.spotVX = 0;
        sim.spotVY = 0;
      }
      if (sim.mode === 'hover') {
        sim.releaseAt = -1;
        sim.introAt = -1;
        setActiveState(true, x, y);
      }
      wakeLoop();
    };

    const onMove = (ev: PointerEvent) => {
      const [x, y] = toLocal(ev);
      sim.pointerX = x;
      sim.pointerY = y;
      wakeLoop();
    };

    const onLeave = (ev: PointerEvent) => {
      sim.hovering = false;
      if (sim.mode === 'hover') {
        if (ev.pointerType === 'touch') sim.releaseAt = sim.elapsed + 1.1;
        else setActiveState(false);
      }
      wakeLoop();
    };

    const onDown = (ev: PointerEvent) => {
      const [x, y] = toLocal(ev);
      if (sim.mode === 'click') {
        sim.introAt = -1;
        sim.releaseAt = -1;
        setActiveState(!sim.active, x, y);
      } else if (!sim.active) {
        setActiveState(true, x, y);
      }
      if (configRef.current.clickPulse && !reduceMotion && sim.active) {
        sim.ripples.push({ x, y, radius: 0, power: 1 });
      }
      wakeLoop();
    };

    const onOutside = (ev: PointerEvent) => {
      if (sim.mode === 'click' && sim.active && !container.contains(ev.target as Node)) {
        setActiveState(false);
      }
    };

    const onFocus = (ev: FocusEvent<HTMLDivElement>) => {
      if (ev.currentTarget.contains(ev.relatedTarget as Node | null)) return;
      if (sim.mode === 'hover') setActiveState(true);
    };

    const onBlur = (ev: FocusEvent<HTMLDivElement>) => {
      if (ev.currentTarget.contains(ev.relatedTarget as Node | null)) return;
      if (sim.mode === 'hover' && !sim.hovering) setActiveState(false);
    };

    const syncMode = () => {
      const mode = configRef.current.trigger;
      if (sim.mode === mode) return;
      const prev = sim.mode;
      sim.mode = mode;
      if (!prev) return;
      if (mode === 'always') {
        sim.releaseAt = -1;
        setActiveState(true);
      } else if (prev === 'always' && !sim.hovering) {
        setActiveState(false);
      }
    };

    container.addEventListener('pointerenter', onEnter);
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerleave', onLeave);
    container.addEventListener('pointerdown', onDown);
    document.addEventListener('pointerdown', onOutside);

    const ro = new ResizeObserver(() => {
      rebuildGrid();
      wakeLoop();
    });
    ro.observe(container);

    let introFired = false;
    const io = new IntersectionObserver((entries) => {
      sim.visible = entries.some((e) => e.isIntersecting);
      const cfg = configRef.current;
      if (sim.visible && !introFired && (cfg.trigger === 'always' || (cfg.intro && !reduceMotion))) {
        introFired = true;
        rebuildGrid();
        sim.introAt = sim.elapsed + cfg.introDelay / 1000;
      }
      if (sim.visible) wakeLoop();
    });
    io.observe(container);

    controlsRef.current = { onFocus, onBlur, syncMode, wakeLoop };
    sim.mode = configRef.current.trigger;
    rebuildGrid();
    sim.pointerX = sim.width / 2;
    sim.pointerY = sim.height / 2;
    sim.spotX = sim.pointerX;
    sim.spotY = sim.pointerY;
    sim.originX = sim.width / 2;
    sim.originY = sim.height / 2;

    return () => {
      sim.alive = false;
      cancelAnimationFrame(sim.raf);
      ro.disconnect();
      io.disconnect();
      container.removeEventListener('pointerenter', onEnter);
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerleave', onLeave);
      container.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerdown', onOutside);
      controlsRef.current = null;
    };
  }, []);

  useEffect(() => {
    controlsRef.current?.syncMode();
    controlsRef.current?.wakeLoop();
  });

  return (
    <div
      ref={rootRef}
      data-theme={tone}
      data-active={active || undefined}
      style={{ '--pixel-card-radius': `${radius}px`, ...style } as CSSProperties}
      onFocus={disableFocus ? undefined : (e) => controlsRef.current?.onFocus(e)}
      onBlur={disableFocus ? undefined : (e) => controlsRef.current?.onBlur(e)}
      tabIndex={disableFocus ? -1 : 0}
      className={`group relative overflow-hidden rounded-[var(--pixel-card-radius,24px)] isolate outline-none select-none [-webkit-tap-highlight-color:transparent] [&>:not(canvas):not([data-rim])]:relative [&>:not(canvas):not([data-rim])]:z-[1] ${SURFACE_CLASSES[tone]} ${className}`.trim()}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 block h-full w-full"
      />
      {children}
      <span data-rim aria-hidden="true" className={RIM_CLASSES[tone]} />
    </div>
  );
}
