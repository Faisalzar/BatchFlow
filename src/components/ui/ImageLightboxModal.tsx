'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X, ZoomIn, ZoomOut } from 'lucide-react';
import { sanitizeSafeUrl } from '@/lib/sanitize';

interface ImageLightboxModalProps {
  images: string[];
  initialIndex?: number;
  title?: string;
  open: boolean;
  onClose: () => void;
}

export function ImageLightboxModal({
  images,
  initialIndex = 0,
  title,
  open,
  onClose,
}: ImageLightboxModalProps) {
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (open) {
      setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1))));
      setZoomed(false);
    }
  }, [open, initialIndex, images.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex((prev) => (prev + 1) % images.length);
        setZoomed(false);
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((prev) => (prev - 1 + images.length) % images.length);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, images.length, onClose]);

  const safeImages = images
    .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowRelative: true }))
    .filter(Boolean);

  if (!open || safeImages.length === 0) return null;

  const safeIdx = Math.max(0, Math.min(index, safeImages.length - 1));
  const currentUrl = safeImages[safeIdx];

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-black/90 backdrop-blur-md text-white"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Image viewer'}
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">{title || 'Attached Image'}</p>
          <p className="text-xs text-rose-200/75 font-mono-num">
            Page {safeIdx + 1} of {safeImages.length}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            {zoomed ? 'Fit Screen' : 'Zoom In'}
          </button>
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Open</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/10 hover:bg-rose-600/80 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div
        className="relative flex-1 flex items-center justify-center overflow-auto p-4 sm:p-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {safeImages.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIndex((prev) => (prev - 1 + safeImages.length) % safeImages.length);
              setZoomed(false);
            }}
            aria-label="Previous page"
            className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/70 hover:bg-black text-white shadow-lg cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={currentUrl}
          alt={`${title || 'Attachment'} page ${safeIdx + 1}`}
          decoding="async"
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={
            zoomed
              ? 'max-w-none w-auto max-h-none h-auto rounded-lg shadow-2xl cursor-zoom-out'
              : 'max-h-[76vh] max-w-full w-auto object-contain rounded-xl shadow-2xl cursor-zoom-in'
          }
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIndex((prev) => (prev + 1) % images.length);
              setZoomed(false);
            }}
            aria-label="Next page"
            className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/70 hover:bg-black text-white shadow-lg cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Multi-Page Thumbnails Strip */}
      {images.length > 1 && (
        <div
          className="flex items-center justify-center gap-2 overflow-x-auto px-4 py-3 border-t border-white/10 bg-black/60"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((src, i) => (
            <button
              key={`${src.slice(0, 40)}-${i}`}
              type="button"
              onClick={() => {
                setIndex(i);
                setZoomed(false);
              }}
              className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition cursor-pointer ${
                i === safeIdx
                  ? 'border-[#E11D48] ring-2 ring-[#E11D48]/40 scale-105'
                  : 'border-white/20 opacity-65 hover:opacity-100'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Page ${i + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-mono-num">
                {i + 1}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
