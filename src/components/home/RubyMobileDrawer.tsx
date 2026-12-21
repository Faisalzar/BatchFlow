'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  Layers,
  LogOut,
  MessageSquare,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';

export interface MobileNavEntry {
  id: string;
  label: string;
  caption: string;
  active?: boolean;
  href?: string;
  onSelect?: () => void;
}

interface RubyMobileDrawerProps {
  open: boolean;
  onClose: () => void;
  navEntries: MobileNavEntry[];
  isAuthenticatedUser: boolean;
  userRoleLabel?: string;
  dashboardHref: string;
  onLogout: () => Promise<void> | void;
}

const ENTRY_ICONS = [Compass, Layers, Sparkles, CreditCard, MessageSquare];

/**
 * Spacious editorial mobile sheet drawer shared across `/` and `/contact`,
 * locking background scroll cleanly and providing clear touch targets without crowding.
 */
export function RubyMobileDrawer({
  open,
  onClose,
  navEntries,
  isAuthenticatedUser,
  userRoleLabel,
  dashboardHref,
  onLogout,
}: RubyMobileDrawerProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Dimmed Interactive Scrim Overlay */}
          <motion.div
            key="ruby-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="lg:hidden fixed inset-0 top-[57px] z-40 bg-[#1B0D11]/45 dark:bg-black/65 backdrop-blur-xs"
          />

          {/* Floating Editorial Menu Sheet */}
          <motion.nav
            key="ruby-mobile-sheet"
            aria-label="Mobile Navigation"
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="lg:hidden fixed left-0 right-0 top-[57px] z-50 max-h-[calc(100dvh-57px)] overflow-y-auto rounded-b-[28px] border-b border-rose-950/15 dark:border-rose-200/15 bg-[#FAF4F3] dark:bg-[#140409] shadow-2xl px-4 pt-4 pb-6 space-y-5"
          >
            {/* Primary Sections / Route List */}
            <div className="space-y-1.5">
              <p className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#765F66] dark:text-rose-200/60">
                Navigate
              </p>
              <div className="space-y-1.5">
                {navEntries.map((entry, idx) => {
                  const Icon = ENTRY_ICONS[idx % ENTRY_ICONS.length];
                  const rowCls = `w-full flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left border transition-colors ${
                    entry.active
                      ? 'border-[#BE123C]/30 bg-[#BE123C]/10 dark:border-[#FDA4AF]/30 dark:bg-[#E11D48]/18 text-[#BE123C] dark:text-white'
                      : 'border-rose-950/8 dark:border-rose-200/10 bg-white/80 dark:bg-[#220710]/85 text-[#1B0D11] dark:text-rose-50 hover:border-[#BE123C]/30'
                  }`;

                  const inner = (
                    <>
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            entry.active
                              ? 'bg-[#BE123C] text-white dark:bg-[#E11D48]'
                              : 'bg-[#BE123C]/10 text-[#BE123C] dark:bg-rose-950 dark:text-[#FDA4AF]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold truncate">{entry.label}</span>
                          <span className="block text-[11px] text-[#5E454C] dark:text-rose-200/70 truncate">
                            {entry.caption}
                          </span>
                        </span>
                      </span>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 ${
                          entry.active ? 'text-[#BE123C] dark:text-[#FDA4AF]' : 'text-[#765F66] dark:text-rose-200/50'
                        }`}
                      />
                    </>
                  );

                  if (entry.href) {
                    return (
                      <Link key={entry.id} href={entry.href} onClick={onClose} className={rowCls}>
                        {inner}
                      </Link>
                    );
                  }

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        window.setTimeout(() => entry.onSelect?.(), 70);
                      }}
                      className={`${rowCls} cursor-pointer`}
                    >
                      {inner}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Three Dedicated Role Access Portals */}
            {!isAuthenticatedUser && (
              <div className="space-y-2">
                <p className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#765F66] dark:text-rose-200/60">
                  Dedicated Portals
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Link
                    href="/register"
                    onClick={onClose}
                    className="rounded-2xl border border-[#BE123C]/20 bg-rose-50/90 dark:bg-rose-950/45 p-2.5 text-center space-y-1"
                  >
                    <UserCheck className="h-4 w-4 mx-auto text-[#BE123C] dark:text-[#FDA4AF]" />
                    <span className="block text-xs font-semibold text-[#1B0D11] dark:text-white">
                      Tutor
                    </span>
                    <span className="block text-[10px] text-[#BE123C] dark:text-rose-300">
                      Sign Up
                    </span>
                  </Link>
                  <Link
                    href="/login?portal=parent"
                    onClick={onClose}
                    className="rounded-2xl border border-emerald-500/25 bg-emerald-50/90 dark:bg-emerald-950/40 p-2.5 text-center space-y-1"
                  >
                    <Users className="h-4 w-4 mx-auto text-[#059669] dark:text-emerald-300" />
                    <span className="block text-xs font-semibold text-[#1B0D11] dark:text-white">
                      Parent
                    </span>
                    <span className="block text-[10px] text-[#059669] dark:text-emerald-300">
                      6-Digit Passcode
                    </span>
                  </Link>
                  <Link
                    href="/student-login"
                    onClick={onClose}
                    className="rounded-2xl border border-amber-500/25 bg-amber-50/90 dark:bg-amber-950/40 p-2.5 text-center space-y-1"
                  >
                    <GraduationCap className="h-4 w-4 mx-auto text-amber-700 dark:text-amber-300" />
                    <span className="block text-xs font-semibold text-[#1B0D11] dark:text-white">
                      Student
                    </span>
                    <span className="block text-[10px] text-amber-700 dark:text-amber-300">
                      4-Digit PIN
                    </span>
                  </Link>
                </div>
              </div>
            )}

            {/* Primary Actions Footer */}
            <div className="pt-2 border-t border-rose-950/10 dark:border-rose-200/10 space-y-2.5">
              {isAuthenticatedUser ? (
                <div className="flex items-center gap-2.5">
                  <Link
                    href={dashboardHref}
                    onClick={onClose}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#BE123C] to-[#E11D48] px-4 py-3 text-sm font-semibold text-white shadow-md"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    <span className="capitalize">
                      Open {userRoleLabel ? `${userRoleLabel} ` : ''}Dashboard
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      onClose();
                      await onLogout();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-xs font-semibold text-[#BE123C] dark:text-rose-200 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/register"
                    onClick={onClose}
                    className="w-full inline-flex items-center justify-between rounded-full bg-gradient-to-r from-[#BE123C] to-[#E11D48] pl-5 pr-2 py-2 text-sm font-semibold text-white shadow-md"
                  >
                    <span>Start Free Right Now</span>
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-[#1B0D11]">
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </Link>
                  <Link
                    href="/login"
                    onClick={onClose}
                    className="w-full min-h-[44px] inline-flex items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#220710] px-4 py-3 text-xs font-semibold text-[#1B0D11] dark:text-rose-100"
                  >
                    Log in to Existing Account
                  </Link>
                </div>
              )}
            </div>
          </motion.nav>
        </>
      )}
    </AnimatePresence>
  );
}
