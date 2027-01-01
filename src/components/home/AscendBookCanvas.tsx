'use client';

import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js';
import { createBookTextures } from '@/components/home/bookTextures';

interface Stop {
  p: number;
  v: number;
}

// Edge-normalized horizontal swing ratios (multiplied by dynamic viewport half-width)
const STOPS_X_EDGE: Stop[] = [
  { p: 0.0, v: 0.0 },
  { p: 0.25, v: -1.1 },
  { p: 0.48, v: 1.1 },
  { p: 0.72, v: -1.06 },
  { p: 1.0, v: 0.0 },
];

const STOPS_Y: Stop[] = [
  { p: 0.0, v: -2.08 },
  { p: 0.25, v: 0.44 },
  { p: 0.48, v: -0.16 },
  { p: 0.72, v: 0.24 },
  { p: 1.0, v: 0.72 },
];

const STOPS_S: Stop[] = [
  { p: 0.0, v: 1.3 },
  { p: 0.25, v: 0.86 },
  { p: 0.48, v: 0.9 },
  { p: 0.72, v: 0.86 },
  { p: 1.0, v: 0.9 },
];

const STOPS_OPEN: Stop[] = [
  { p: 0.0, v: 1.0 },
  { p: 0.14, v: 0.96 },
  { p: 0.34, v: 0.16 },
  { p: 0.45, v: 0.0 },
  { p: 0.78, v: 0.0 },
  { p: 0.9, v: 0.78 },
  { p: 1.0, v: 1.0 },
];

const STOPS_ROT_X: Stop[] = [
  { p: 0.0, v: -0.52 },
  { p: 0.26, v: 0.16 },
  { p: 0.48, v: 0.26 },
  { p: 0.72, v: -0.22 },
  { p: 1.0, v: -0.44 },
];

const STOPS_ROT_Y: Stop[] = [
  { p: 0.0, v: 0.0 },
  { p: 0.26, v: Math.PI * 0.56 },
  { p: 0.48, v: Math.PI * 1.12 },
  { p: 0.72, v: Math.PI * 1.68 },
  { p: 1.0, v: Math.PI * 2.0 },
];

const STOPS_ROT_Z: Stop[] = [
  { p: 0.0, v: 0.0 },
  { p: 0.26, v: 0.15 },
  { p: 0.48, v: -0.14 },
  { p: 0.72, v: 0.12 },
  { p: 1.0, v: 0.0 },
];

const STOPS_ALPHA: Stop[] = [
  { p: 0.0, v: 1.0 },
  { p: 0.12, v: 1.0 },
  { p: 0.22, v: 0.12 },
  { p: 0.76, v: 0.12 },
  { p: 0.88, v: 1.0 },
  { p: 1.0, v: 1.0 },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleStops(stops: Stop[], p: number): number {
  if (p <= stops[0].p) return stops[0].v;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (p <= b.p) {
      const span = Math.max(1e-5, b.p - a.p);
      const raw = clamp((p - a.p) / span, 0, 1);
      const smooth = raw * raw * (3 - 2 * raw);
      return lerp(a.v, b.v, smooth);
    }
  }
  return stops[stops.length - 1].v;
}

function hexVec(hex: string): THREE.Vector3 {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
}

const FinalCompositeShader = {
  uniforms: {
    iTime: { value: 0 },
    tDiffuse: { value: null },
    bloomTexture: { value: null },
    uBg: { value: hexVec('#0E0307') },
    uFlameA: { value: hexVec('#9F1239') },
    uFlameB: { value: hexVec('#FDA4AF') },
    uFlameAmt: { value: 0.16 },
    uIsDark: { value: 1.0 },
    uBookOpacity: { value: 1.0 },
    uBloomAmt: { value: 0.24 },
    uSimpleBg: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float iTime;
    uniform sampler2D tDiffuse;
    uniform sampler2D bloomTexture;
    uniform vec3 uBg;
    uniform vec3 uFlameA;
    uniform vec3 uFlameB;
    uniform float uFlameAmt;
    uniform float uIsDark;
    uniform float uBookOpacity;
    uniform float uBloomAmt;
    uniform float uSimpleBg;
    varying vec2 vUv;

    vec3 warp3d(vec3 pos, float t) {
      float curv = 0.8;
      float a = 1.9;
      float b = 0.7;
      pos *= 2.0;
      pos.x += curv * sin(t + a * pos.y) + t * b;
      pos.y += curv * cos(t + a * pos.x);
      pos.y += curv * sin(t + a * pos.z) + t * b;
      pos.z += curv * cos(t + a * pos.y);
      pos.z += curv * sin(t + a * pos.x) + t * b;
      pos.x += curv * cos(t + a * pos.z);
      return 0.5 + 0.5 * cos(pos + vec3(1.0, 2.0, 4.0));
    }

    void main() {
      vec2 uv = 2.0 * vUv - 1.0;
      vec4 sceneCol = texture2D(tDiffuse, vUv);
      vec3 bloom = uBloomAmt > 0.001 ? texture2D(bloomTexture, vUv).rgb : vec3(0.0);
      float vignette = 1.0 - (uIsDark > 0.5 ? 0.36 : 0.08) * length(uv);
      vec3 bg = uBg * vignette;

      vec3 backdrop = bg;
      if (uSimpleBg < 0.5) {
        vec3 w = pow(warp3d(vec3(uv.x, sin(uv.y), uv.y), iTime * 1.1), vec3(1.5));
        vec3 flame = 1.35 * uFlameA * w.x;
        flame *= w.y;
        flame += uFlameB * w.z;
        flame *= smoothstep(0.28, 1.0, abs(uv.y));
        float md = smoothstep(-0.7, 1.0, -uv.y * uv.x);
        flame *= md * md;
        backdrop += (uIsDark > 0.5 ? flame * uFlameAmt : -flame * (uFlameAmt * 0.32));
      } else {
        float softGlow = (1.0 - smoothstep(0.0, 1.25, length(uv))) * 0.06;
        backdrop += (uIsDark > 0.5 ? uFlameA * softGlow : vec3(0.0));
      }

      float mask = clamp(sceneCol.a * uBookOpacity, 0.0, 1.0);
      vec3 lit = backdrop * (1.0 - mask) + sceneCol.rgb * uBookOpacity;
      gl_FragColor = vec4(lit + (uIsDark > 0.5 ? bloom * (uBloomAmt * uBookOpacity) : vec3(0.0)), 1.0);
    }
  `,
};

/** Build curved page top + edge skirt geometries that smoothly deform between closed & open arch. */
function buildDeformablePage(
  pageW: number,
  pageH: number,
  blockT: number,
  side: 'left' | 'right',
  nx = 16,
  ny = 10
) {
  const s = side === 'right' ? 1 : -1;
  const topVerts = new Float32Array((nx + 1) * (ny + 1) * 3);
  const topUVs = new Float32Array((nx + 1) * (ny + 1) * 2);
  const topIndices: number[] = [];

  for (let ix = 0; ix <= nx; ix++) {
    const u = ix / nx;
    for (let iy = 0; iy <= ny; iy++) {
      const v = iy / ny;
      const idx = ix * (ny + 1) + iy;
      topVerts[idx * 3] = s * u * pageW;
      topVerts[idx * 3 + 1] = (v - 0.5) * pageH;
      topVerts[idx * 3 + 2] = blockT;
      topUVs[idx * 2] = side === 'right' ? u : 1 - u;
      topUVs[idx * 2 + 1] = v;
    }
  }

  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      const a = ix * (ny + 1) + iy;
      const b = a + 1;
      const c = (ix + 1) * (ny + 1) + iy;
      const d = c + 1;
      if (side === 'right') {
        topIndices.push(a, c, b, c, d, b);
      } else {
        topIndices.push(a, b, c, c, b, d);
      }
    }
  }

  const topNorms = new Float32Array((nx + 1) * (ny + 1) * 3);
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.BufferAttribute(topVerts, 3));
  topGeo.setAttribute('normal', new THREE.BufferAttribute(topNorms, 3));
  topGeo.setAttribute('uv', new THREE.BufferAttribute(topUVs, 2));
  topGeo.setIndex(topIndices);

  // Side walls (outer fore-edge + top/bottom horizontal edges + spine endcap)
  const foreSegs = ny;
  const tbSegs = nx;
  const skirtVertCount = (foreSegs + 1) * 2 + (tbSegs + 1) * 4;
  const skirtVerts = new Float32Array(skirtVertCount * 3);
  const skirtUVs = new Float32Array(skirtVertCount * 2);
  const skirtIndices: number[] = [];

  const pushStrip = (
    count: number,
    baseVIdx: number,
    flipWinding: boolean,
    uRepeats: number
  ) => {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const vBase = baseVIdx + i * 2;
      skirtUVs[vBase * 2] = t * uRepeats;
      skirtUVs[vBase * 2 + 1] = 1;
      skirtUVs[(vBase + 1) * 2] = t * uRepeats;
      skirtUVs[(vBase + 1) * 2 + 1] = 0;
    }
    for (let i = 0; i < count; i++) {
      const a = baseVIdx + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (!flipWinding) {
        skirtIndices.push(a, b, c, c, b, d);
      } else {
        skirtIndices.push(a, c, b, c, d, b);
      }
    }
  };

  let offset = 0;
  pushStrip(foreSegs, offset, side === 'left', 2);
  offset += (foreSegs + 1) * 2;
  pushStrip(tbSegs, offset, side === 'left', 2); // Top Y edge
  offset += (tbSegs + 1) * 2;
  pushStrip(tbSegs, offset, side === 'right', 2); // Bottom Y edge

  // Static analytical outward normals for fore/top/bottom walls (avoids computeVertexNormals per frame)
  const skirtNorms = new Float32Array(skirtVertCount * 3);
  let nCursor = 0;
  const pushNorms = (vertsCount: number, nxv: number, nyv: number, nzv: number) => {
    for (let i = 0; i < vertsCount; i++) {
      skirtNorms[nCursor * 3] = nxv;
      skirtNorms[nCursor * 3 + 1] = nyv;
      skirtNorms[nCursor * 3 + 2] = nzv;
      nCursor++;
    }
  };
  pushNorms((foreSegs + 1) * 2, s, 0, 0);
  pushNorms((tbSegs + 1) * 2, 0, 1, 0);
  pushNorms((tbSegs + 1) * 2, 0, -1, 0);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.BufferAttribute(skirtVerts, 3));
  skirtGeo.setAttribute('normal', new THREE.BufferAttribute(skirtNorms, 3));
  skirtGeo.setAttribute('uv', new THREE.BufferAttribute(skirtUVs, 2));
  skirtGeo.setIndex(skirtIndices);

  const colX = new Float32Array(nx + 1);
  const colZ = new Float32Array(nx + 1);

  const update = (openAmt: number, wavePhase = 0) => {
    const zCurve = (u: number) => {
      const gutterDip = lerp(1.0, 0.24 + 0.76 * Math.min(1, u * 3.8), openAmt);
      const arch = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.22 * openAmt;
      const subtleRipple =
        Math.sin(u * Math.PI) * Math.sin(wavePhase + u * 2.5) * 0.014 * openAmt;
      return blockT * gutterDip + arch + subtleRipple;
    };

    const topAttr = topGeo.getAttribute('position') as THREE.BufferAttribute;
    const topNormAttr = topGeo.getAttribute('normal') as THREE.BufferAttribute;
    const tArr = topAttr.array as Float32Array;
    const nArr = topNormAttr.array as Float32Array;

    for (let ix = 0; ix <= nx; ix++) {
      const u = ix / nx;
      colZ[ix] = zCurve(u);
      colX[ix] = s * (u * pageW - 0.055 * openAmt * Math.sin(u * Math.PI));
    }

    for (let ix = 0; ix <= nx; ix++) {
      const leftIdx = side === 'right' ? Math.max(0, ix - 1) : Math.min(nx, ix + 1);
      const rightIdx = side === 'right' ? Math.min(nx, ix + 1) : Math.max(0, ix - 1);
      const dx = colX[rightIdx] - colX[leftIdx];
      const dz = colZ[rightIdx] - colZ[leftIdx];
      const len = Math.hypot(dx, dz) || 1;
      const nxv = -dz / len;
      const nzv = dx / len;
      const xBend = colX[ix];
      const zVal = colZ[ix];
      for (let iy = 0; iy <= ny; iy++) {
        const idx = (ix * (ny + 1) + iy) * 3;
        tArr[idx] = xBend;
        tArr[idx + 2] = zVal;
        nArr[idx] = nxv;
        nArr[idx + 1] = 0;
        nArr[idx + 2] = nzv;
      }
    }
    topAttr.needsUpdate = true;
    topNormAttr.needsUpdate = true;

    const sAttr = skirtGeo.getAttribute('position') as THREE.BufferAttribute;
    const sArr = sAttr.array as Float32Array;
    let cursor = 0;

    const setV = (idx: number, x: number, y: number, z: number) => {
      sArr[idx * 3] = x;
      sArr[idx * 3 + 1] = y;
      sArr[idx * 3 + 2] = z;
    };

    // 1. Fore-edge wall (u = 1)
    const foreZTop = colZ[nx];
    const foreX = s * pageW;
    for (let iy = 0; iy <= foreSegs; iy++) {
      const y = (iy / foreSegs - 0.5) * pageH;
      setV(cursor++, foreX, y, foreZTop);
      setV(cursor++, foreX, y, 0.008);
    }

    // 2. Top edge (+Y = +pageH/2)
    for (let ix = 0; ix <= tbSegs; ix++) {
      setV(cursor++, colX[ix], pageH * 0.5, colZ[ix]);
      setV(cursor++, colX[ix], pageH * 0.5, 0.008);
    }

    // 3. Bottom edge (-Y = -pageH/2)
    for (let ix = 0; ix <= tbSegs; ix++) {
      setV(cursor++, colX[ix], -pageH * 0.5, colZ[ix]);
      setV(cursor++, colX[ix], -pageH * 0.5, 0.008);
    }

    sAttr.needsUpdate = true;
  };

  update(1, 0);
  return { topGeo, skirtGeo, update };
}

/** Single curved paper leaf hovering cleanly above the open book page surface. */
function buildSingleLeaf(pageW: number, pageH: number, blockT: number, side: 'left' | 'right') {
  const s = side === 'right' ? 1 : -1;
  const nx = 18;
  const ny = 10;
  const verts = new Float32Array((nx + 1) * (ny + 1) * 3);
  const norms = new Float32Array((nx + 1) * (ny + 1) * 3);
  const uvs = new Float32Array((nx + 1) * (ny + 1) * 2);
  const indices: number[] = [];

  for (let ix = 0; ix <= nx; ix++) {
    const u = ix / nx;
    for (let iy = 0; iy <= ny; iy++) {
      const v = iy / ny;
      const idx = ix * (ny + 1) + iy;
      verts[idx * 3] = s * u * pageW;
      verts[idx * 3 + 1] = (v - 0.5) * (pageH - 0.02);
      verts[idx * 3 + 2] = 0;
      uvs[idx * 2] = side === 'right' ? u : 1 - u;
      uvs[idx * 2 + 1] = v;
    }
  }
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      const a = ix * (ny + 1) + iy;
      const b = a + 1;
      const c = (ix + 1) * (ny + 1) + iy;
      const d = c + 1;
      if (side === 'right') indices.push(a, c, b, c, d, b);
      else indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const colX = new Float32Array(nx + 1);
  const colZ = new Float32Array(nx + 1);

  const update = (openAmt: number, lift: number) => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const nArr = normAttr.array as Float32Array;

    for (let ix = 0; ix <= nx; ix++) {
      const u = ix / nx;
      const gutterDip = lerp(1.0, 0.24 + 0.76 * Math.min(1, u * 3.8), openAmt);
      const baseArch = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.22 * openAmt;
      const pageTopZ = blockT * gutterDip + baseArch;
      const floatHeight = 0.036 * openAmt + Math.sin(u * Math.PI * 0.9) * (0.14 * lift);
      colX[ix] = s * (u * (pageW - 0.03) - 0.055 * openAmt * Math.sin(u * Math.PI));
      colZ[ix] = pageTopZ + floatHeight;
    }

    for (let ix = 0; ix <= nx; ix++) {
      const leftIdx = side === 'right' ? Math.max(0, ix - 1) : Math.min(nx, ix + 1);
      const rightIdx = side === 'right' ? Math.min(nx, ix + 1) : Math.max(0, ix - 1);
      const dx = colX[rightIdx] - colX[leftIdx];
      const dz = colZ[rightIdx] - colZ[leftIdx];
      const len = Math.hypot(dx, dz) || 1;
      const nxv = -dz / len;
      const nzv = dx / len;
      const xVal = colX[ix];
      const zVal = colZ[ix];
      for (let iy = 0; iy <= ny; iy++) {
        const idx = (ix * (ny + 1) + iy) * 3;
        arr[idx] = xVal;
        arr[idx + 2] = zVal;
        nArr[idx] = nxv;
        nArr[idx + 1] = 0;
        nArr[idx + 2] = nzv;
      }
    }
    attr.needsUpdate = true;
    normAttr.needsUpdate = true;
  };
  update(1, 0);
  return { geo, update };
}

export const AscendBookCanvas = memo(function AscendBookCanvas({
  isDark,
  onReady,
}: {
  isDark: boolean;
  onReady?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(isDark);

  useEffect(() => {
    darkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(pointer: coarse)').matches;

    const width = canvas.clientWidth || window.innerWidth || 1280;
    const height = Math.max(1, canvas.clientHeight || window.innerHeight || 720);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const getDpr = () => Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 2.0 : 1.5);
    const dpr = getDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    scene.background = null;

    // Tighter near/far frustum boosts mobile 16-bit depth precision by ~25x cleanly
    const camera = new THREE.PerspectiveCamera(40, width / height, 2.5, 25);
    camera.position.set(0, 0, 8);
    scene.add(camera);

    // Three-point editorial book lighting (calibrated to prevent Dark Mode page overexposure)
    const ambientLight = new THREE.AmbientLight('#FFF4F0', 0.85);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight('#FFF6EC', 1.12);
    keyLight.position.set(-2.2, 4.8, 5.4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#FDA4AF', 1.18);
    rimLight.position.set(4.5, 2.2, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight('#FDE68A', 0.32, 18);
    fillLight.position.set(2.2, -1.6, 5.4);
    scene.add(fillLight);

    // Single-pass scene render target -> half-res bloom composer -> final composite (saves 50%+ GPU work)
    const rtW = Math.max(1, Math.floor(width * dpr));
    const rtH = Math.max(1, Math.floor(height * dpr));
    const halfW = Math.max(1, Math.floor(width * 0.5));
    const halfH = Math.max(1, Math.floor(height * 0.5));

    // Avoid multisampled FBO resolve (samples > 0) & HalfFloatType EffectComposer on coarse mobile GPUs to stop scroll flicker
    const msaaSamples =
      !isCoarsePointer && renderer.capabilities.isWebGL2
        ? Math.min(4, renderer.capabilities.maxSamples || 4)
        : 0;
    const sceneRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      samples: msaaSamples,
    });

    let bloomRT: THREE.WebGLRenderTarget | null = null;
    let bloomComposer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isCoarsePointer) {
      bloomRT = new THREE.WebGLRenderTarget(halfW, halfH, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: false,
      });
      bloomComposer = new EffectComposer(renderer, bloomRT);
      bloomComposer.renderToScreen = false;
      bloomComposer.setPixelRatio(1);
      bloomComposer.setSize(halfW, halfH);
      bloomComposer.addPass(new TexturePass(sceneRT.texture));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(halfW, halfH), 0.12, 0.52, 0.97);
      bloomComposer.addPass(bloomPass);
      bloomComposer.addPass(new ShaderPass(GammaCorrectionShader));
    }

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quadMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(FinalCompositeShader.uniforms),
      vertexShader: FinalCompositeShader.vertexShader,
      fragmentShader: FinalCompositeShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    quadMat.uniforms.tDiffuse.value = sceneRT.texture;
    quadMat.uniforms.bloomTexture.value = bloomComposer ? bloomComposer.renderTarget1.texture : sceneRT.texture;
    quadMat.uniforms.uBloomAmt.value = !isCoarsePointer ? 0.24 : 0.0;
    quadMat.uniforms.uSimpleBg.value = isCoarsePointer ? 1.0 : 0.0;
    const quadScene = new THREE.Scene();
    const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quadScene.add(new THREE.Mesh(quadGeo, quadMat));

    // Textures & Real Wider Multi-Part Hardbound Book Hierarchy
    const textures = createBookTextures();
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    for (const val of Object.values(textures)) {
      if (val && typeof val === 'object' && 'isTexture' in val) {
        const tex = val as THREE.Texture;
        tex.anisotropy = maxAniso;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
      }
    }
    const PAGE_W = 1.72;
    const PAGE_H = 1.92;
    const BLOCK_T = 0.19;
    const BOARD_W = PAGE_W + 0.09;
    const BOARD_H = PAGE_H + 0.12;
    const BOARD_T = 0.056;

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const bookTiltGroup = new THREE.Group();
    worldGroup.add(bookTiltGroup);

    // Soft additive aura plane behind book
    const haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uGlow: { value: hexVec('#9F1239') },
        uIntensity: { value: 1.55 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uGlow;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.3);
          gl_FragColor = vec4(uGlow * a * uIntensity, a * 0.65);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      side: THREE.DoubleSide,
    });
    const haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), haloMat);
    haloMesh.position.set(0, 0, -0.7);
    worldGroup.add(haloMesh);

    // Shared book leather, board rim, endpaper, gold foil & page materials
    const leatherRimMat = new THREE.MeshStandardMaterial({
      color: '#2B0713',
      roughness: 0.46,
      metalness: 0.12,
    });
    const endpaperMat = new THREE.MeshStandardMaterial({
      color: '#4C0D22',
      roughness: 0.72,
      metalness: 0.04,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#E7B98E',
      roughness: 0.22,
      metalness: 0.92,
    });

    const frontFaceMat = new THREE.MeshStandardMaterial({
      map: darkRef.current ? textures.frontCoverDark : textures.frontCoverLight,
      bumpMap: textures.frontCoverBump,
      bumpScale: 0.018,
      roughness: 0.44,
      metalness: 0.14,
    });
    const backFaceMat = new THREE.MeshStandardMaterial({
      map: darkRef.current ? textures.backCoverDark : textures.backCoverLight,
      bumpMap: textures.backCoverBump,
      bumpScale: 0.018,
      roughness: 0.44,
      metalness: 0.14,
    });
    const spineMat = new THREE.MeshStandardMaterial({
      map: darkRef.current ? textures.spineDark : textures.spineLight,
      bumpMap: textures.spineBump,
      bumpScale: 0.02,
      roughness: 0.44,
      metalness: 0.18,
    });

    const leftPageTopMat = new THREE.MeshStandardMaterial({
      map: textures.leftPageMap,
      bumpMap: textures.paperBumpMap,
      bumpScale: 0.005,
      roughness: 0.86,
      metalness: 0.0,
    });
    const rightPageTopMat = new THREE.MeshStandardMaterial({
      map: textures.rightPageMap,
      bumpMap: textures.paperBumpMap,
      bumpScale: 0.005,
      roughness: 0.86,
      metalness: 0.0,
    });
    const leftLeafMat = new THREE.MeshStandardMaterial({
      map: textures.leftPageMap,
      bumpMap: textures.paperBumpMap,
      bumpScale: 0.004,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const rightLeafMat = new THREE.MeshStandardMaterial({
      map: textures.rightPageMap,
      bumpMap: textures.paperBumpMap,
      bumpScale: 0.004,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const pageEdgeMat = new THREE.MeshStandardMaterial({
      map: textures.pageEdgeMap,
      roughness: 0.88,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    // Left Wing Hierarchy (hinges around spine X -> -BLOCK_T when closed)
    const leftWing = new THREE.Group();
    bookTiltGroup.add(leftWing);

    const boardGeo = new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_T);
    const leftBoard = new THREE.Mesh(boardGeo, [
      leatherRimMat,
      leatherRimMat,
      leatherRimMat,
      leatherRimMat,
      endpaperMat,
      frontFaceMat,
    ]);
    leftBoard.position.set(-BOARD_W * 0.5, 0, -BOARD_T * 0.5);
    leftWing.add(leftBoard);

    const leftPageData = buildDeformablePage(PAGE_W, PAGE_H, BLOCK_T, 'left');
    const leftPageTop = new THREE.Mesh(leftPageData.topGeo, leftPageTopMat);
    leftWing.add(leftPageTop);
    const leftPageSkirt = new THREE.Mesh(leftPageData.skirtGeo, pageEdgeMat);
    leftWing.add(leftPageSkirt);

    // Right Wing Hierarchy (hinges around spine X -> +BLOCK_T when closed)
    const rightWing = new THREE.Group();
    bookTiltGroup.add(rightWing);

    const rightBoard = new THREE.Mesh(boardGeo, [
      leatherRimMat,
      leatherRimMat,
      leatherRimMat,
      leatherRimMat,
      endpaperMat,
      backFaceMat,
    ]);
    rightBoard.position.set(BOARD_W * 0.5, 0, -BOARD_T * 0.5);
    rightWing.add(rightBoard);

    const rightPageData = buildDeformablePage(PAGE_W, PAGE_H, BLOCK_T, 'right');
    const rightPageTop = new THREE.Mesh(rightPageData.topGeo, rightPageTopMat);
    rightWing.add(rightPageTop);
    const rightPageSkirt = new THREE.Mesh(rightPageData.skirtGeo, pageEdgeMat);
    rightWing.add(rightPageSkirt);

    // 2 Fluttering Loose Paper Sheets near the open spine gutter
    const leftLeaf = buildSingleLeaf(PAGE_W, PAGE_H, BLOCK_T, 'left');
    const leftLeafMesh = new THREE.Mesh(leftLeaf.geo, leftLeafMat);
    leftLeafMesh.position.z = 0;
    leftWing.add(leftLeafMesh);

    const rightLeaf = buildSingleLeaf(PAGE_W, PAGE_H, BLOCK_T, 'right');
    const rightLeafMesh = new THREE.Mesh(rightLeaf.geo, rightLeafMat);
    rightLeafMesh.position.z = 0;
    rightWing.add(rightLeafMesh);

    // Raised Curved Leather Spine + 5 Gold-Trimmed Spine Cord Ribs
    const spineGroup = new THREE.Group();
    bookTiltGroup.add(spineGroup);

    const spineWidthClosed = (BLOCK_T + BOARD_T) * 2 + 0.016;
    const spineGeo = new THREE.BoxGeometry(spineWidthClosed, BOARD_H, 0.072);
    const spineMesh = new THREE.Mesh(spineGeo, [
      leatherRimMat,
      leatherRimMat,
      goldMat,
      goldMat,
      leatherRimMat,
      spineMat,
    ]);
    spineMesh.position.set(0, 0, -0.028);
    spineGroup.add(spineMesh);

    // 5 Raised Tactile Cord Ribs along Spine outer ridge
    const ribGeo = new THREE.BoxGeometry(spineWidthClosed + 0.012, 0.036, 0.022);
    const ribOffsets = [-0.74, -0.44, 0.0, 0.44, 0.74];
    for (const ry of ribOffsets) {
      const rib = new THREE.Mesh(ribGeo, goldMat);
      rib.position.set(0, ry, -0.068);
      spineGroup.add(rib);
    }

    // Crimson Silk Bookmark Ribbon curling out the lower center spine gutter
    const ribbonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.15, 0.02),
      new THREE.Vector3(0.03, -0.68, 0.06),
      new THREE.Vector3(0.09, -1.04, 0.10),
      new THREE.Vector3(0.16, -1.24, 0.03),
    ]);
    const ribbonGeo = new THREE.TubeGeometry(ribbonCurve, 22, 0.018, 6, false);
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: '#9F1239',
      roughness: 0.65,
      metalness: 0.08,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.scale.set(1.6, 1, 0.35);
    bookTiltGroup.add(ribbonMesh);

    // Atmospheric Starlight / Ruby Champagne Motes
    const starCount = 1100;
    const starPos = new Float32Array(starCount * 3);
    const starSeed = new Float32Array(starCount);
    const starBright = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 46 + Math.random() * 44;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = r * Math.cos(phi);
      starSeed[i] = Math.random() * Math.PI * 2;
      starBright[i] = 0.32 + Math.random() * 0.68;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('seed', new THREE.BufferAttribute(starSeed, 1));
    starGeo.setAttribute('bright', new THREE.BufferAttribute(starBright, 1));

    const starMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: hexVec('#FFE4E8') },
        uRes: { value: new THREE.Vector2(width, height) },
        uAlphaScale: { value: 0.9 },
      },
      vertexShader: `
        attribute float seed;
        attribute float bright;
        uniform float uTime;
        uniform vec2 uRes;
        varying float vTw;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vTw = bright * (0.58 + 0.42 * sin(uTime * 1.4 + seed));
          gl_PointSize = max(2.2 * (uRes.y / 900.0) * (75.0 / max(-mv.z, 1.0)), 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uAlphaScale;
        varying float vTw;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(uColor, core * vTw * uAlphaScale);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    scene.add(stars);

    // Floating Foreground Warm Motes (drifting gently like Ascend dust motes)
    const moteCount = 190;
    const motePos = new Float32Array(moteCount * 3);
    const moteSize = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 10;
      motePos[i * 3 + 1] = (Math.random() - 0.5) * 7;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 4 - 0.5;
      moteSize[i] = 10 + Math.random() * 16;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute('size', new THREE.BufferAttribute(moteSize, 1));
    const moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: hexVec('#FDE68A') },
        uRes: { value: new THREE.Vector2(width, height) },
        uAlpha: { value: 0.42 },
      },
      vertexShader: `
        attribute float size;
        uniform float uTime;
        uniform vec2 uRes;
        varying float vFade;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.4 + position.y * 1.4) * 0.35;
          p.y += cos(uTime * 0.35 + position.x * 1.2) * 0.3;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vFade = smoothstep(0.5, 2.0, -mv.z);
          gl_PointSize = clamp(size * (uRes.y / 900.0) / max(-mv.z, 0.5), 1.0, 18.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying float vFade;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(uColor, a * vFade * uAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    // State Tracking
    let curP = 0;
    let curX = 0;
    let curY = STOPS_Y[0].v;
    let curS = STOPS_S[0].v;
    let lastAppliedDark: boolean | null = null;
    let curOpen = 1.0;
    let curRotX = STOPS_ROT_X[0].v;
    let curRotY = STOPS_ROT_Y[0].v;
    let curRotZ = STOPS_ROT_Z[0].v;
    let lastPageOpen = -1;

    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      pointerX = clamp((e.clientX / w - 0.5) * 2, -1, 1);
      pointerY = clamp((e.clientY / h - 0.5) * 2, -1, 1);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    // Cached layout metrics (prevents forced synchronous scrollHeight reflows every frame)
    let viewW = width;
    let viewH = height;
    const getMaxScroll = (fallbackH: number) =>
      Math.max(
        1,
        (document.documentElement.scrollHeight || document.body.scrollHeight) -
          Math.max(1, window.innerHeight || fallbackH)
      );
    let cachedMaxScroll = getMaxScroll(viewH);

    const refreshMaxScroll = () => {
      cachedMaxScroll = getMaxScroll(viewH);
    };

    let pendingResizeRaf = 0;
    const applyResize = () => {
      pendingResizeRaf = 0;
      const nextW = canvas.clientWidth || window.innerWidth || 1280;
      const nextH = Math.max(1, canvas.clientHeight || window.innerHeight || 720);
      refreshMaxScroll();

      if (nextW === viewW && nextH === viewH) return;
      // Ignore mobile browser toolbar collapse/expand jitter so MSAA FBO never flashes mid-scroll
      if (isCoarsePointer && nextW === viewW && Math.abs(nextH - viewH) < 150) {
        return;
      }

      viewW = nextW;
      viewH = nextH;
      const nextDpr = getDpr();
      const nextRtW = Math.max(1, Math.floor(viewW * nextDpr));
      const nextRtH = Math.max(1, Math.floor(viewH * nextDpr));
      const nextHalfW = Math.max(1, Math.floor(viewW * 0.5));
      const nextHalfH = Math.max(1, Math.floor(viewH * 0.5));

      camera.aspect = viewW / viewH;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(viewW, viewH, false);
      sceneRT.setSize(nextRtW, nextRtH);
      if (bloomComposer && bloomPass) {
        bloomComposer.setSize(nextHalfW, nextHalfH);
        bloomPass.resolution.set(nextHalfW, nextHalfH);
      }
      starMat.uniforms.uRes.value.set(viewW, viewH);
      moteMat.uniforms.uRes.value.set(viewW, viewH);
    };
    const handleResize = () => {
      if (pendingResizeRaf) window.cancelAnimationFrame(pendingResizeRaf);
      pendingResizeRaf = window.requestAnimationFrame(applyResize);
    };
    window.addEventListener('resize', handleResize, { passive: true });
    const ro = new ResizeObserver(() => refreshMaxScroll());
    ro.observe(document.documentElement);

    // Initialize book pose & signal ready
    const bootTime = performance.now();
    const ENTRY_DUR = prefersReduced ? 0.01 : 1.5;
    const ENTRY_START_Y = -4.2;

    onReady?.();

    let prev = bootTime;
    let rafId = 0;

    const animate = (now: number) => {
      const dt = clamp((now - prev) / 1000, 0.001, 0.05);
      prev = now;
      const elapsed = (now - bootTime) / 1000;

      // Sync theme palette, lighting & bloom uniforms ONLY when theme changes
      const dark = darkRef.current;
      if (lastAppliedDark !== dark) {
        lastAppliedDark = dark;
        frontFaceMat.map = dark ? textures.frontCoverDark : textures.frontCoverLight;
        backFaceMat.map = dark ? textures.backCoverDark : textures.backCoverLight;
        spineMat.map = dark ? textures.spineDark : textures.spineLight;
        frontFaceMat.needsUpdate = true;
        backFaceMat.needsUpdate = true;
        spineMat.needsUpdate = true;
        leatherRimMat.color.set(dark ? '#2B0713' : '#DECBC7');
        endpaperMat.color.set(dark ? '#4C0D22' : '#EAD9D5');
        goldMat.color.set(dark ? '#E7B98E' : '#BA848E');

        if (dark) {
          quadMat.uniforms.uBg.value.set(0.055, 0.012, 0.027); // #0E0307 deep oxblood void
          quadMat.uniforms.uFlameA.value.set(0.62, 0.07, 0.22); // #9F1239 ruby flame
          quadMat.uniforms.uFlameB.value.set(0.99, 0.64, 0.69); // #FDA4AF soft rose
          quadMat.uniforms.uFlameAmt.value = 0.14;
          quadMat.uniforms.uIsDark.value = 1.0;
          quadMat.uniforms.uBloomAmt.value = !isCoarsePointer ? 0.24 : 0.0;
          haloMat.uniforms.uGlow.value.set(0.62, 0.07, 0.22);
          haloMat.uniforms.uIntensity.value = 1.32;
          starMat.uniforms.uColor.value.set(1.0, 0.89, 0.91);
          starMat.uniforms.uAlphaScale.value = 0.82;
          moteMat.uniforms.uColor.value.set(0.99, 0.9, 0.54);
          moteMat.uniforms.uAlpha.value = 0.36;
          ambientLight.intensity = 0.72;
          keyLight.intensity = 0.98;
          fillLight.intensity = 0.34;
          rimLight.intensity = 1.42;
          leftPageTopMat.color.set('#E2D4CC');
          rightPageTopMat.color.set('#E2D4CC');
          leftLeafMat.color.set('#DFCFC6');
          rightLeafMat.color.set('#DFCFC6');
          if (bloomPass) {
            bloomPass.strength = 0.12;
            bloomPass.radius = 0.52;
            bloomPass.threshold = 0.97;
          }
          stars.visible = true;
        } else {
          quadMat.uniforms.uBg.value.set(0.922, 0.890, 0.886); // #EBE3E2 warm cream ground
          quadMat.uniforms.uFlameA.value.set(0.75, 0.07, 0.24);
          quadMat.uniforms.uFlameB.value.set(0.98, 0.88, 0.90);
          quadMat.uniforms.uFlameAmt.value = 0.08;
          quadMat.uniforms.uIsDark.value = 0.0;
          quadMat.uniforms.uBloomAmt.value = 0.0;
          haloMat.uniforms.uGlow.value.set(0.96, 0.82, 0.86);
          haloMat.uniforms.uIntensity.value = 0.22;
          starMat.uniforms.uColor.value.set(0.75, 0.12, 0.28);
          starMat.uniforms.uAlphaScale.value = 0.0;
          moteMat.uniforms.uColor.value.set(0.95, 0.72, 0.78);
          moteMat.uniforms.uAlpha.value = 0.22;
          ambientLight.intensity = 1.05;
          keyLight.intensity = 1.32;
          fillLight.intensity = 0.32;
          rimLight.intensity = 1.12;
          leftPageTopMat.color.set('#FFFFFF');
          rightPageTopMat.color.set('#FFFFFF');
          leftLeafMat.color.set('#FFFFFF');
          rightLeafMat.color.set('#FFFFFF');
          if (bloomPass) {
            bloomPass.strength = 0.08;
            bloomPass.radius = 0.4;
            bloomPass.threshold = 0.96;
          }
          stars.visible = false;
        }
      }
      quadMat.uniforms.iTime.value = elapsed;

      // Compute normalized scroll progress using cached maxScroll (zero reflow)
      const targetP = clamp((window.scrollY || window.pageYOffset || 0) / cachedMaxScroll, 0, 1);

      // Frame-rate-independent exponential smoothing tuned to pair crisply with Lenis
      if (prefersReduced) {
        curP = targetP;
      } else {
        curP += (targetP - curP) * (1 - Math.exp(-16 * dt));
      }

      const visibleHalfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const visibleHalfW = visibleHalfH * clamp(viewW / viewH, 0.42, 2.2);
      const isPortraitMobile = viewW < 768 && viewH > viewW;
      const edgeMult = visibleHalfW * (viewW >= 768 ? 1.0 : 0.56);
      const aspectScale = isPortraitMobile
        ? clamp(visibleHalfW / 2.44, 0.52, 0.76)
        : clamp(viewW / viewH / 0.96, 0.52, 1.0);
      const archBoost = Math.sin(clamp(curP, 0, 1) * Math.PI);
      const endBoost = clamp((curP - 0.8) / 0.2, 0, 1);
      const mobileScrollBoost = isPortraitMobile ? 1.0 + 0.26 * archBoost : 1.0;
      const damp = prefersReduced ? 1 : 1 - Math.exp(-11 * dt);

      let targetY = sampleStops(STOPS_Y, curP) * lerp(0.84, 1.0, aspectScale);
      if (isPortraitMobile) {
        const heroLift = (1 - clamp(curP / 0.16, 0, 1)) * 0.34;
        const endSmooth = endBoost * endBoost * (3 - 2 * endBoost);
        targetY += heroLift + endSmooth * 1.06;
      }

      curX = lerp(curX, sampleStops(STOPS_X_EDGE, curP) * edgeMult, damp);
      curY = lerp(curY, targetY, damp);
      curS = lerp(curS, sampleStops(STOPS_S, curP) * aspectScale * mobileScrollBoost, damp);
      curOpen = lerp(curOpen, sampleStops(STOPS_OPEN, curP), damp);
      curRotX = lerp(curRotX, sampleStops(STOPS_ROT_X, curP), damp);
      curRotY = lerp(curRotY, sampleStops(STOPS_ROT_Y, curP), damp);
      curRotZ = lerp(curRotZ, sampleStops(STOPS_ROT_Z, curP), damp);

      const pDamp = 1 - Math.exp(-9 * dt);
      smoothPX += (pointerX - smoothPX) * pDamp;
      smoothPY += (pointerY - smoothPY) * pDamp;

      // Subtle scroll-linked camera zoom, ambient mid-scroll fade & warm fill shimmer
      quadMat.uniforms.uBookOpacity.value = sampleStops(STOPS_ALPHA, curP);
      const camZ = 8 - Math.sin(curP * Math.PI) * 0.42;
      if (Math.abs(camera.position.z - camZ) > 0.001) {
        camera.position.z = camZ;
      }
      fillLight.position.x = 2.2 + smoothPX * 2.4;
      fillLight.position.y = -1.6 - smoothPY * 1.4;

      const entryT = clamp(elapsed / ENTRY_DUR, 0, 1);
      const entryEase = 1 - Math.pow(1 - entryT, 3);
      const entryY = (1 - entryEase) * ENTRY_START_Y;
      const idleBreathY = prefersReduced ? 0 : Math.sin(elapsed * 1.15) * 0.045;

      worldGroup.position.set(curX, curY + entryY + idleBreathY, 0);
      worldGroup.scale.setScalar(curS);

      // Combine scroll rotation + gentle responsive mouse look
      const idleSwivel = prefersReduced ? 0 : Math.sin(elapsed * 0.65) * 0.045;
      bookTiltGroup.rotation.set(
        curRotX - smoothPY * 0.13,
        curRotY + smoothPX * 0.21 + idleSwivel,
        curRotZ
      );

      // Hinge angles & dynamic sliding pivot spacing with closed clearance (no Z-fighting)
      const hingeX = lerp(BLOCK_T + 0.014, 0.022, curOpen);
      const wingAngle = lerp(Math.PI * 0.482, -0.18, curOpen);
      leftWing.position.set(-hingeX, 0, 0);
      leftWing.rotation.y = wingAngle;
      rightWing.position.set(hingeX, 0, 0);
      rightWing.rotation.y = -wingAngle;

      // Keep ribbed leather spine strictly behind board hinges while scaling smoothly
      spineGroup.scale.x = lerp(1.0, 0.28, curOpen);
      spineGroup.position.z = lerp(-0.022, -0.044, curOpen);
      ribbonMesh.visible = curOpen > 0.015;
      ribbonMesh.scale.y = clamp(lerp(0.05, 1.0, curOpen), 0.001, 1);

      // Pure open-driven deterministic deformation (eliminates velocity-threshold normal jumps)
      if (Math.abs(curOpen - lastPageOpen) > 0.0001) {
        lastPageOpen = curOpen;
        leftPageData.update(curOpen, 0);
        rightPageData.update(curOpen, 0);

        const flutter = clamp(Math.sin(curOpen * Math.PI) * 0.85 + curOpen * 0.2, 0, 1);
        leftLeafMesh.visible = curOpen > 0.025;
        rightLeafMesh.visible = curOpen > 0.025;
        leftLeaf.update(curOpen, flutter);
        rightLeaf.update(curOpen, flutter * 0.86);
      }

      // Continuous GPU-only micro-flutter scaling smoothly by open amount (zero vertex rebuilds)
      if (!prefersReduced && curOpen > 0.025) {
        const idleWeight = clamp((curOpen - 0.025) * 4, 0, 1);
        leftLeafMesh.rotation.y = Math.sin(elapsed * 1.25) * 0.014 * idleWeight;
        rightLeafMesh.rotation.y = -Math.sin(elapsed * 1.25 + 0.8) * 0.014 * idleWeight;
      } else {
        leftLeafMesh.rotation.y = 0;
        rightLeafMesh.rotation.y = 0;
      }

      haloMesh.quaternion.copy(camera.quaternion);
      starMat.uniforms.uTime.value = elapsed;
      moteMat.uniforms.uTime.value = elapsed;

      // Render 3D scene ONCE into sceneRT, optional desktop bloom, then direct Fullscreen composite (no HalfFloat FBO thrash)
      renderer.setRenderTarget(sceneRT);
      renderer.clear();
      renderer.render(scene, camera);
      if (dark && bloomComposer) {
        bloomComposer.render();
      }
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(quadScene, quadCamera);

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (pendingResizeRaf) window.cancelAnimationFrame(pendingResizeRaf);
      ro.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      sceneRT.dispose();
      bloomRT?.dispose();
      quadGeo.dispose();
      quadMat.dispose();
      boardGeo.dispose();
      leftPageData.topGeo.dispose();
      leftPageData.skirtGeo.dispose();
      rightPageData.topGeo.dispose();
      rightPageData.skirtGeo.dispose();
      leftLeaf.geo.dispose();
      rightLeaf.geo.dispose();
      spineGeo.dispose();
      ribGeo.dispose();
      ribbonGeo.dispose();
      starGeo.dispose();
      moteGeo.dispose();
      haloMesh.geometry.dispose();
      leatherRimMat.dispose();
      endpaperMat.dispose();
      goldMat.dispose();
      frontFaceMat.dispose();
      backFaceMat.dispose();
      spineMat.dispose();
      leftPageTopMat.dispose();
      rightPageTopMat.dispose();
      leftLeafMat.dispose();
      rightLeafMat.dispose();
      pageEdgeMat.dispose();
      ribbonMat.dispose();
      haloMat.dispose();
      starMat.dispose();
      moteMat.dispose();
      textures.dispose();
      bloomComposer?.dispose();
      renderer.dispose();
    };
  }, [onReady]);

  return (
    <canvas
      ref={canvasRef}
      className="ascend-book-canvas"
      aria-hidden="true"
    />
  );
});
