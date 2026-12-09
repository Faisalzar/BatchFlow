'use client';

import React, { useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { cn } from '@/lib/utils';

interface TiltedCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}

export function TiltedCard({
  children,
  className,
  maxTilt = 9,
}: TiltedCardProps) {
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawScale = useMotionValue(1);

  const rotateX = useSpring(rawRotateX, { stiffness: 260, damping: 24 });
  const rotateY = useSpring(rawRotateY, { stiffness: 260, damping: 24 });
  const scale = useSpring(rawScale, { stiffness: 280, damping: 24 });

  const [glare, setGlare] = useState({ x: 50, y: 50, active: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    rawRotateY.set((px - 0.5) * (maxTilt * 2));
    rawRotateX.set((0.5 - py) * (maxTilt * 2));
    rawScale.set(1.015);
    setGlare({ x: px * 100, y: py * 100, active: true });
  };

  const reset = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawScale.set(1);
    setGlare((g) => ({ ...g, active: false }));
  };

  return (
    <div style={{ perspective: 1100 }} className="w-full">
      <motion.div
        onMouseMove={handleMouseMove}
        onMouseLeave={reset}
        style={{
          rotateX,
          rotateY,
          scale,
          transformStyle: 'preserve-3d',
        }}
        className={cn('relative overflow-hidden rounded-2xl will-change-transform', className)}
      >
        {children}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: glare.active ? 0.25 : 0,
            background: `radial-gradient(circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.45), transparent 60%)`,
          }}
        />
      </motion.div>
    </div>
  );
}
