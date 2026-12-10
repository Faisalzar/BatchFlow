'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface Contact3DSceneProps {
  theme: 'light' | 'dark';
  /** Normalized 0..1 scroll progress updated smoothly by GSAP ScrollTrigger */
  progressRef: React.MutableRefObject<number>;
  className?: string;
}

/**
 * Interactive Three.js 3D architectural centerpiece for BatchFlow Contact Us.
 * Scrubbed cleanly via GSAP ScrollTrigger progressRef + pointer parallax.
 */
export function Contact3DScene({ theme, progressRef, className = '' }: Contact3DSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const [webglFallback, setWebglFallback] = useState(false);

  const sceneRefs = useRef<{
    coreMat?: THREE.MeshPhysicalMaterial;
    wireMat?: THREE.MeshBasicMaterial;
    ringMat?: THREE.MeshStandardMaterial;
    accentRingMat?: THREE.MeshStandardMaterial;
    plateTopMat?: THREE.MeshStandardMaterial;
    plateMidMat?: THREE.MeshStandardMaterial;
    plateBotMat?: THREE.MeshStandardMaterial;
    pointsMat?: THREE.PointsMaterial;
    keyLight?: THREE.DirectionalLight;
    rimLight?: THREE.PointLight;
  }>({});

  // Synchronize light/dark palette dynamically without rebuilding WebGL context
  useEffect(() => {
    const refs = sceneRefs.current;
    const isDark = theme === 'dark';

    if (refs.coreMat) {
      refs.coreMat.color.set(isDark ? '#3B82F6' : '#1D4ED8');
      refs.coreMat.emissive.set(isDark ? '#1D4ED8' : '#1E40AF');
      refs.coreMat.emissiveIntensity = isDark ? 0.42 : 0.2;
    }
    if (refs.wireMat) {
      refs.wireMat.color.set(isDark ? '#93C5FD' : '#60A5FA');
      refs.wireMat.opacity = isDark ? 0.55 : 0.4;
    }
    if (refs.ringMat) {
      refs.ringMat.color.set(isDark ? '#E4E4E7' : '#09090B');
    }
    if (refs.accentRingMat) {
      refs.accentRingMat.color.set(isDark ? '#60A5FA' : '#2563EB');
    }
    if (refs.plateTopMat) {
      refs.plateTopMat.color.set(isDark ? '#FFFFFF' : '#09090B');
    }
    if (refs.plateMidMat) {
      refs.plateMidMat.color.set(isDark ? '#3B82F6' : '#1D4ED8');
    }
    if (refs.plateBotMat) {
      refs.plateBotMat.color.set(isDark ? '#93C5FD' : '#60A5FA');
    }
    if (refs.pointsMat) {
      refs.pointsMat.color.set(isDark ? '#60A5FA' : '#1D4ED8');
      refs.pointsMat.opacity = isDark ? 0.7 : 0.45;
    }
    if (refs.rimLight) {
      refs.rimLight.intensity = isDark ? 3.2 : 2.1;
    }
  }, [theme]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.15, 7.2);

    const ambientLight = new THREE.AmbientLight('#FFFFFF', 1.15);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.2);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight('#3B82F6', themeRef.current === 'dark' ? 3.2 : 2.1, 20);
    rimLight.position.set(-4, -2, 4);
    scene.add(rimLight);

    // Master Group driven by scroll + pointer
    const masterGroup = new THREE.Group();
    scene.add(masterGroup);

    const isDarkInit = themeRef.current === 'dark';

    // 1. Central Crystalline Core
    const coreGeo = new THREE.IcosahedronGeometry(0.92, 0);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: isDarkInit ? '#3B82F6' : '#1D4ED8',
      emissive: isDarkInit ? '#1D4ED8' : '#1E40AF',
      emissiveIntensity: isDarkInit ? 0.42 : 0.2,
      metalness: 0.2,
      roughness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.15,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    masterGroup.add(coreMesh);

    const wireGeo = new THREE.IcosahedronGeometry(1.18, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: isDarkInit ? '#93C5FD' : '#60A5FA',
      wireframe: true,
      transparent: true,
      opacity: isDarkInit ? 0.55 : 0.4,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    masterGroup.add(wireMesh);

    // 2. Three Architectural Tenant Layer Plates + Concentric Rings
    const ringGeo = new THREE.TorusGeometry(2.05, 0.032, 16, 96);
    const ringMat = new THREE.MeshStandardMaterial({
      color: isDarkInit ? '#E4E4E7' : '#09090B',
      metalness: 0.6,
      roughness: 0.25,
    });
    const outerRing = new THREE.Mesh(ringGeo, ringMat);
    outerRing.rotation.x = Math.PI * 0.36;
    outerRing.rotation.y = Math.PI * 0.12;
    masterGroup.add(outerRing);

    const accentRingGeo = new THREE.TorusGeometry(1.62, 0.025, 16, 80);
    const accentRingMat = new THREE.MeshStandardMaterial({
      color: isDarkInit ? '#60A5FA' : '#2563EB',
      metalness: 0.45,
      roughness: 0.25,
    });
    const innerRing = new THREE.Mesh(accentRingGeo, accentRingMat);
    innerRing.rotation.x = -Math.PI * 0.28;
    innerRing.rotation.z = Math.PI * 0.18;
    masterGroup.add(innerRing);

    // Three floating slab cards representing Tutor, Parent & Student isolated layers
    const plateGeo = new THREE.BoxGeometry(1.05, 0.12, 0.72);
    const plateTopMat = new THREE.MeshStandardMaterial({
      color: isDarkInit ? '#FFFFFF' : '#09090B',
      metalness: 0.25,
      roughness: 0.28,
    });
    const plateMidMat = new THREE.MeshStandardMaterial({
      color: isDarkInit ? '#3B82F6' : '#1D4ED8',
      metalness: 0.25,
      roughness: 0.25,
    });
    const plateBotMat = new THREE.MeshStandardMaterial({
      color: isDarkInit ? '#93C5FD' : '#60A5FA',
      metalness: 0.25,
      roughness: 0.3,
    });

    const plateTop = new THREE.Mesh(plateGeo, plateTopMat);
    const plateMid = new THREE.Mesh(plateGeo, plateMidMat);
    const plateBot = new THREE.Mesh(plateGeo, plateBotMat);
    masterGroup.add(plateTop, plateMid, plateBot);

    // 3. Ambient Particle Constellation
    const particleCount = 130;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const r = 2.5 + Math.random() * 2.3;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pointsMat = new THREE.PointsMaterial({
      color: isDarkInit ? '#60A5FA' : '#1D4ED8',
      size: 0.045,
      transparent: true,
      opacity: isDarkInit ? 0.7 : 0.45,
    });
    const pointsMesh = new THREE.Points(pointsGeo, pointsMat);
    scene.add(pointsMesh);

    sceneRefs.current = {
      coreMat,
      wireMat,
      ringMat,
      accentRingMat,
      plateTopMat,
      plateMidMat,
      plateBotMat,
      pointsMat,
      keyLight,
      rimLight,
    };

    // Size & Pixel Ratio management
    const resize = () => {
      if (!renderer || !container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Subtle Pointer Parallax
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    const onPointerLeave = () => {
      pointer.tx = 0;
      pointer.ty = 0;
    };
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const elapsed = reduceMotion ? 0 : clock.getElapsedTime();
      const scrollP = Math.max(0, Math.min(1, progressRef.current));

      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;

      // ScrollTrigger-driven camera & architectural assembly choreography
      camera.position.z = 8.25 - scrollP * 1.45;
      camera.position.y = 0.25 - scrollP * 0.25;

      masterGroup.rotation.y = elapsed * 0.22 + scrollP * Math.PI * 1.35 + pointer.x * 0.28;
      masterGroup.rotation.x = Math.sin(elapsed * 0.35) * 0.08 + scrollP * 0.32 + pointer.y * 0.2;

      coreMesh.rotation.y = -elapsed * 0.35 - scrollP * 1.2;
      wireMesh.rotation.y = elapsed * 0.18 + scrollP * 0.8;
      const coreScale = 0.92 + Math.sin(scrollP * Math.PI) * 0.16;
      coreMesh.scale.setScalar(coreScale);

      outerRing.rotation.z = elapsed * 0.2 + scrollP * 1.5;
      innerRing.rotation.z = -elapsed * 0.28 - scrollP * 1.9;

      // Three isolated plates converge cleanly as user scrolls toward the contact form
      const spreadRadius = 1.72 - scrollP * 0.55;
      const angleBase = elapsed * 0.45 + scrollP * 1.8;

      plateTop.position.set(
        Math.cos(angleBase) * spreadRadius,
        0.55 - scrollP * 0.15 + Math.sin(elapsed * 1.1) * 0.06,
        Math.sin(angleBase) * spreadRadius * 0.55
      );
      plateTop.rotation.set(0.18, -angleBase * 0.5, -0.15 * (1 - scrollP));

      plateMid.position.set(
        Math.cos(angleBase + (Math.PI * 2) / 3) * spreadRadius,
        Math.sin(elapsed * 1.1 + 2) * 0.06,
        Math.sin(angleBase + (Math.PI * 2) / 3) * spreadRadius * 0.55
      );
      plateMid.rotation.set(-0.1, angleBase * 0.4, 0.12 * (1 - scrollP));

      plateBot.position.set(
        Math.cos(angleBase + (Math.PI * 4) / 3) * spreadRadius,
        -0.55 + scrollP * 0.15 + Math.sin(elapsed * 1.1 + 4) * 0.06,
        Math.sin(angleBase + (Math.PI * 4) / 3) * spreadRadius * 0.55
      );
      plateBot.rotation.set(0.12, -angleBase * 0.4, 0.08 * (1 - scrollP));

      pointsMesh.rotation.y = elapsed * 0.04 + scrollP * 0.5;
      pointsMesh.rotation.x = pointer.y * 0.08;

      renderer?.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      coreGeo.dispose();
      coreMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      accentRingGeo.dispose();
      accentRingMat.dispose();
      plateGeo.dispose();
      plateTopMat.dispose();
      plateMidMat.dispose();
      plateBotMat.dispose();
      pointsGeo.dispose();
      pointsMat.dispose();
      renderer?.dispose();
    };
  }, [progressRef]);

  if (webglFallback) {
    return (
      <div
        className={`relative flex items-center justify-center rounded-3xl border border-[#E4E4E7] dark:border-white/10 bg-gradient-to-br from-[#F0F9FF] via-white to-[#F9F9FB] dark:from-[#0F172A] dark:via-[#121215] dark:to-[#09090B] ${className}`}
      >
        <div className="text-center space-y-2 p-6">
          <div className="mx-auto h-20 w-20 rounded-2xl bg-[#1D4ED8]/15 border border-[#1D4ED8]/30 flex items-center justify-center">
            <div className="h-10 w-10 rounded-xl bg-[#1D4ED8] rotate-12 shadow-lg" />
          </div>
          <p className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
            BatchFlow Architecture
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-3xl border border-[#E4E4E7] dark:border-white/[0.08] bg-gradient-to-br from-white via-[#F9F9FB] to-[#F0F9FF]/60 dark:from-[#121215] dark:via-[#0D1017] dark:to-[#0B1120] shadow-editorial ${className}`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-label="Interactive 3D BatchFlow visual scene" />

      <div className="pointer-events-none absolute top-4 left-4 right-4 flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BAE6FD] dark:border-sky-800/70 bg-white/85 dark:bg-[#09090B]/80 px-2.5 py-1 font-semibold text-[#1D4ED8] dark:text-sky-300 backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-[#1D4ED8] dark:bg-[#60A5FA] animate-pulse" />
          Interactive 3D · Scroll &amp; Move Cursor
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-center justify-between text-[10px] text-[#52525B] dark:text-zinc-400">
        <span className="rounded-lg bg-white/80 dark:bg-[#09090B]/75 px-2.5 py-1 border border-[#E4E4E7] dark:border-white/10 backdrop-blur-md">
          Three.js + GSAP ScrollTrigger + Lenis
        </span>
        <span className="rounded-lg bg-white/80 dark:bg-[#09090B]/75 px-2.5 py-1 border border-[#E4E4E7] dark:border-white/10 font-mono-num backdrop-blur-md">
          Multi-Tenant Core
        </span>
      </div>
    </div>
  );
}
