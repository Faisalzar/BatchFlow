'use client';

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface AnimatedListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  keyExtractor: (item: T, index: number) => string;
  className?: string;
  stagger?: number;
}

export function AnimatedList<T>({
  items,
  renderItem,
  keyExtractor,
  className,
  stagger = 0.05,
}: AnimatedListProps<T>) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: stagger,
          },
        },
      }}
      className={cn('space-y-2.5', className)}
    >
      <AnimatePresence initial={false}>
        {items.map((item, idx) => (
          <motion.div
            key={keyExtractor(item, idx)}
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{
              duration: 0.26,
              delay: Math.min(idx * stagger, 0.35),
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {renderItem(item, idx)}
          </motion.div>
        ))}
      </AnimatePresence>
    </motion.div>
  );
}
