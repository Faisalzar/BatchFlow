export interface PreloaderImageSpec {
  id: string;
  src: string;
  objectPosition: string;
  treatment: 'crimson-mono' | 'rose-duotone' | 'natural';
}

export interface PreloaderConfig {
  brandName: string;
  subtitle: string;
  colors: {
    crimson: string;
    crimsonDark: string;
    burgundy: string;
    cream: string;
    nearBlack: string;
  };
  images: PreloaderImageSpec[];
  flipIntervalsMs: number[];
  introEndSec: number;
  flipStartSec: number;
  outlineStartSec: number;
  letterRevealStaggerSec: number;
  maskPhaseStartSec: number;
  bgTransitionStartSec: number;
  bgTransitionDurationSec: number;
  scaleDownStartSec: number;
  scaleDownEndSec: number;
  creamFillStartSec: number;
  creamFillDurationSec: number;
  creamFillStaggerSec: number;
  subtitleRevealStartSec: number;
  subtitleRevealDurationSec: number;
  counterFinishSec: number;
  exitStartSec: number;
  hudFadeDurationSec: number;
  maskRevealStartSec: number;
  maskRevealDurationSec: number;
  zoomStartSec: number;
  exitDurationSec: number;
  zoomTargetLetterIndex: number;
}

export const PRELOADER_CONFIG: PreloaderConfig = {
  brandName: 'BATCHFLOW',
  subtitle: 'TUITION & COACHING OS · ₹0 COMMISSION',
  colors: {
    crimson: '#98021B',
    crimsonDark: '#2A070F',
    burgundy: '#310F12',
    cream: '#EFE5D5',
    nearBlack: '#101010',
  },
  images: [
    { id: 's01', src: '/images/preloader/sheet-01.webp', objectPosition: '50% 34%', treatment: 'crimson-mono' },
    { id: 's02', src: '/images/preloader/sheet-02.webp', objectPosition: '42% 48%', treatment: 'crimson-mono' },
    { id: 's03', src: '/images/preloader/sheet-03.webp', objectPosition: '50% 30%', treatment: 'crimson-mono' },
    { id: 's04', src: '/images/preloader/sheet-04.webp', objectPosition: '50% 52%', treatment: 'crimson-mono' },
    { id: 's05', src: '/images/preloader/sheet-05.webp', objectPosition: '48% 35%', treatment: 'crimson-mono' },
    { id: 's06', src: '/images/preloader/sheet-06.webp', objectPosition: '50% 28%', treatment: 'rose-duotone' },
    { id: 's07', src: '/images/preloader/sheet-07.webp', objectPosition: '38% 58%', treatment: 'rose-duotone' },
    { id: 's08', src: '/images/preloader/sheet-08.webp', objectPosition: '44% 32%', treatment: 'rose-duotone' },
    { id: 's09', src: '/images/preloader/sheet-09.webp', objectPosition: '50% 42%', treatment: 'rose-duotone' },
    { id: 's10', src: '/images/preloader/sheet-10.webp', objectPosition: '52% 38%', treatment: 'rose-duotone' },
    { id: 's11', src: '/images/preloader/sheet-11.webp', objectPosition: '50% 46%', treatment: 'rose-duotone' },
    { id: 's12', src: '/images/preloader/sheet-12.webp', objectPosition: '48% 38%', treatment: 'natural' },
    { id: 's13', src: '/images/preloader/sheet-13.webp', objectPosition: '50% 50%', treatment: 'natural' },
    { id: 's14', src: '/images/preloader/sheet-14.webp', objectPosition: '50% 34%', treatment: 'natural' },
    { id: 's15', src: '/images/preloader/sheet-15.webp', objectPosition: '46% 52%', treatment: 'natural' },
    { id: 's16', src: '/images/preloader/sheet-16.webp', objectPosition: '50% 40%', treatment: 'natural' },
    { id: 's17', src: '/images/preloader/sheet-17.webp', objectPosition: '56% 36%', treatment: 'natural' },
    { id: 's18', src: '/images/preloader/sheet-18.webp', objectPosition: '48% 36%', treatment: 'natural' },
  ],
  // Accelerating editorial sheet intervals (0.20s -> 3.38s continuously through outlined text reveal)
  flipIntervalsMs: [
    450, 400, 340, 290, 240, 200, 165, 135, 110, 95, 80, 70, 65, 65, 60, 60, 58, 55, 55, 55, 55, 55,
    55, 55, 55, 55,
  ],
  introEndSec: 0.45,
  flipStartSec: 0.2,
  outlineStartSec: 1.75,
  letterRevealStaggerSec: 0.065,
  maskPhaseStartSec: 3.0,
  bgTransitionStartSec: 3.05,
  bgTransitionDurationSec: 0.45,
  scaleDownStartSec: 3.5,
  scaleDownEndSec: 4.05,
  creamFillStartSec: 4.05,
  creamFillDurationSec: 0.14,
  creamFillStaggerSec: 0.06,
  subtitleRevealStartSec: 4.62,
  subtitleRevealDurationSec: 0.34,
  counterFinishSec: 5.43,
  exitStartSec: 5.83,
  hudFadeDurationSec: 0.25,
  maskRevealStartSec: 5.96,
  maskRevealDurationSec: 0.28,
  zoomStartSec: 6.0,
  exitDurationSec: 1.45,
  // Index 4 is 'H' in BATCHFLOW (solid vertical stems + crossbar intersection for clean zoom-through)
  zoomTargetLetterIndex: 4,
};
