'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  drawer?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
  drawer = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#09090B]/55 backdrop-blur-sm"
          />

          {drawer ? (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title || 'Panel'}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className={cn(
                'fixed right-0 top-0 bottom-0 z-50 w-full bg-white dark:bg-[#121215] border-l border-[#E4E4E7] dark:border-white/10 shadow-2xl flex flex-col',
                maxWidthClass || 'max-w-2xl'
              )}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E7] dark:border-white/10 px-5 py-4">
                <div>
                  {title && (
                    <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close panel"
                  className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#F0F9FF] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5">{children}</div>
            </motion.div>
          ) : (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title || 'Dialog'}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              className={cn(
                'relative z-50 w-[94vw] max-h-[90vh] flex flex-col rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] shadow-2xl',
                maxWidthClass
              )}
            >
              {(title || subtitle) && (
                <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E7] dark:border-white/10 px-5 py-4">
                  <div>
                    {title && (
                      <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                        {title}
                      </h3>
                    )}
                    {subtitle && (
                      <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close modal"
                    className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#F0F9FF] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              )}
              <div className="overflow-y-auto p-5">{children}</div>
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
}
