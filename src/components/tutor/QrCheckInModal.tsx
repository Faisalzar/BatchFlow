'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  CheckCircle2,
  Loader2,
  QrCode,
  RefreshCw,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/Modal';
import { Student } from '@/types/database';

interface QrCheckInModalProps {
  open: boolean;
  onClose: () => void;
  sessionName: string;
  dateStr: string;
  onScanCode: (rawToken: string) => Promise<{
    ok: boolean;
    student?: Student;
    alreadyPresent?: boolean;
    error?: string;
  }>;
}

interface ScanLogEntry {
  id: string;
  name: string;
  level: string;
  code: string;
  alreadyPresent: boolean;
  time: string;
}

function playCheckInChime(success: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 880 : 320, ctx.currentTime);
    if (success) {
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
    setTimeout(() => void ctx.close().catch(() => null), 260);
  } catch {
    // Ignore blocked audio context
  }
}

export function QrCheckInModal({
  open,
  onClose,
  sessionName,
  dateStr,
  onScanCode,
}: QrCheckInModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<Map<string, number>>(new Map());
  const processingRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [scanLogs, setScanLogs] = useState<ScanLogEntry[]>([]);
  const [banner, setBanner] = useState<{
    tone: 'emerald' | 'sky' | 'rose';
    title: string;
    subtitle: string;
  } | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDetectedToken = useCallback(
    async (raw: string, fromCamera: boolean) => {
      const token = raw.trim();
      if (!token || processingRef.current) return;

      const now = Date.now();
      const prevAt = lastScannedRef.current.get(token) ?? 0;
      if (fromCamera && now - prevAt < 3200) return;

      lastScannedRef.current.set(token, now);
      processingRef.current = true;

      try {
        const res = await onScanCode(token);
        if (!res.ok || !res.student) {
          if (soundEnabled) playCheckInChime(false);
          setBanner({
            tone: 'rose',
            title: 'QR Pass Rejected',
            subtitle: res.error || 'Ask student to show their live 20-second QR Pass inside Student Portal.',
          });
          if (!fromCamera) {
            toast.error(res.error || 'Live 20-second QR Pass required.');
          }
          return;
        }

        const stu = res.student;
        if (soundEnabled) playCheckInChime(true);
        const timeStr = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        setBanner({
          tone: res.alreadyPresent ? 'sky' : 'emerald',
          title: res.alreadyPresent
            ? `Already Present: ${stu.full_name}`
            : `Checked In: ${stu.full_name}`,
          subtitle: `${stu.level} · ${stu.student_code} · ${sessionName} Session (${timeStr})`,
        });

        setScanLogs((prev) => [
          {
            id: `${stu.id}-${now}`,
            name: stu.full_name,
            level: stu.level,
            code: stu.student_code,
            alreadyPresent: Boolean(res.alreadyPresent),
            time: timeStr,
          },
          ...prev.slice(0, 14),
        ]);

        if (!fromCamera) {
          setManualInput('');
        }
      } finally {
        window.setTimeout(() => {
          processingRef.current = false;
        }, fromCamera ? 450 : 120);
      }
    },
    [onScanCode, sessionName, soundEnabled]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      setBanner(null);
      setScanLogs([]);
      return;
    }

    let cancelled = false;
    setCameraState('starting');
    setCameraError('');

    async function startCamera() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Live camera preview is unavailable on this browser. Connect a hardware USB QR scanner gun and click the box below, or mark Present on the list.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 960 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setCameraState('active');

        const scanFrame = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data) {
                void handleDetectedToken(code.data, true);
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (cancelled) return;
        setCameraState('error');
        setCameraError(
          err instanceof Error && /denied|permission|notallowed/i.test(err.message)
            ? 'Camera permission denied. Allow camera access above, or scan using a hardware USB QR scanner below.'
            : 'Could not start camera. Scan with a hardware USB QR scanner below, or mark Present on the list.'
        );
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, facingMode, stopCamera, handleDetectedToken]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    await handleDetectedToken(manualInput, false);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="1-Second QR Door Check-In Kiosk"
      subtitle={`Marks Present automatically for ${sessionName} · ${dateStr}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="grid gap-5 md:grid-cols-12">
        {/* Left Camera Scanner */}
        <div className="md:col-span-7 space-y-3">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-[#0E0307] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraState === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-44 rounded-2xl border-2 border-[#E11D48] shadow-[0_0_0_9999px_rgba(14,3,7,0.48)] relative">
                  <span className="absolute -bottom-6 inset-x-0 text-center text-[11px] font-medium text-white">
                    Point Student QR Badge Here
                  </span>
                </div>
              </div>
            )}

            {cameraState === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-xs gap-2 p-4 text-center">
                <Loader2 className="h-7 w-7 text-[#FDA4AF] animate-spin" />
                <span>Starting classroom door camera...</span>
              </div>
            )}

            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-rose-100 text-xs gap-2.5 p-6 text-center">
                <QrCode className="h-8 w-8 text-amber-400" />
                <p className="max-w-xs leading-relaxed">{cameraError}</p>
              </div>
            )}

            <div className="absolute top-3 right-3 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                title={soundEnabled ? 'Mute chime' : 'Enable chime'}
                className="rounded-lg bg-black/60 backdrop-blur-md p-2 text-white hover:bg-black/80 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                title="Switch Camera"
                className="inline-flex items-center gap-1 rounded-lg bg-black/60 backdrop-blur-md px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-black/80 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Flip Camera
              </button>
            </div>
          </div>

          {banner && (
            <div
              className={`rounded-xl border p-3 flex items-start gap-2.5 text-xs ${
                banner.tone === 'emerald'
                  ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200'
                  : banner.tone === 'sky'
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200'
                    : 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200'
              }`}
            >
              {banner.tone === 'rose' ? (
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold text-sm">{banner.title}</p>
                <p>{banner.subtitle}</p>
              </div>
            </div>
          )}

          {/* Optional Hardware USB QR Scanner Input */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#5E454C] dark:text-rose-200/75">
              Hardware USB QR Scanner (optional — phone/laptop camera scans automatically above)
            </p>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Click here only if using a handheld USB QR scanner..."
                className="flex-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                Check In
              </button>
            </form>
          </div>
        </div>

        {/* Right Live Check-In Feed */}
        <div className="md:col-span-5 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                Live Door Log
              </p>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold font-mono-num text-[#059669]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                {scanLogs.filter((l) => !l.alreadyPresent).length} scanned now
              </span>
            </div>

            {scanLogs.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <QrCode className="h-7 w-7 mx-auto text-[#8C6D75] dark:text-rose-200/45" />
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                  Students open their live 20-second QR Pass inside the Student Portal to mark Present once (+1 Daily Star).
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {scanLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate text-[#1B0D11] dark:text-[#FDF2F4]">
                        {log.name}
                      </p>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/70 font-mono-num">
                        {log.code} · {log.level}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold ${
                        log.alreadyPresent
                          ? 'text-[#B45309] dark:text-amber-300'
                          : 'text-[#059669]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          log.alreadyPresent ? 'bg-[#B45309]' : 'bg-[#059669]'
                        }`}
                      />
                      {log.alreadyPresent ? 'Already In' : 'Present'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 border-t border-rose-950/10 dark:border-rose-200/10 pt-2">
            Door QR Passes refresh every 20 seconds exclusively inside the Student Portal — screenshots &amp; printed QRs are rejected.
          </p>
        </div>
      </div>
    </Modal>
  );
}
