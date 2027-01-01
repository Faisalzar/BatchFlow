'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mic, MicOff, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useClassora } from '@/lib/data-provider';
import { detectActiveSession, getTodayISO } from '@/lib/upi';

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  0: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResult>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function VoiceActionFab() {
  const router = useRouter();
  const { students, activeTuition, markAttendance, canAccess } = useClassora();
  const [listening, setListening] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [commandText, setCommandText] = useState('');

  const executeVoiceCommand = async (raw: string) => {
    const cmd = raw.toLowerCase().trim();
    if (!cmd) return;

    // 1. Navigation intents (strictly gated by staff permissions)
    if (cmd.includes('unpaid') || cmd.includes('fee') || cmd.includes('payment')) {
      if (!canAccess('fees')) {
        toast.error('You do not have Fee Ledger permission.');
        return;
      }
      toast.success(`Voice Intent: Opening Fee Ledger ("${raw}")`);
      router.push('/tutor/fees?filter=unpaid');
      return;
    }
    if (cmd.includes('homework') || cmd.includes('notes') || cmd.includes('assignment')) {
      if (!canAccess('homework')) {
        toast.error('You do not have Homework permission.');
        return;
      }
      toast.success(`Voice Intent: Opening Homework Manager ("${raw}")`);
      router.push('/tutor/homework');
      return;
    }
    if (cmd.includes('attendance') && !cmd.includes('absent') && !cmd.includes('present')) {
      if (!canAccess('attendance')) {
        toast.error('You do not have Attendance permission.');
        return;
      }
      toast.success(`Voice Intent: Opening Attendance ("${raw}")`);
      router.push('/tutor/attendance');
      return;
    }
    if (cmd.includes('student')) {
      toast.success(`Voice Intent: Opening Students Directory ("${raw}")`);
      router.push('/tutor/students');
      return;
    }
    if (cmd.includes('test') || cmd.includes('quiz')) {
      if (!canAccess('tests')) {
        toast.error('You do not have Tests & Quizzes permission.');
        return;
      }
      toast.success(`Voice Intent: Opening Tests & Quizzes ("${raw}")`);
      router.push('/tutor/tests');
      return;
    }

    // 2. Attendance marking intent: "mark <name> absent/present/late"
    const status = cmd.includes('absent')
      ? 'absent'
      : cmd.includes('late')
        ? 'late'
        : cmd.includes('present')
          ? 'present'
          : null;

    if (status) {
      if (!canAccess('attendance')) {
        toast.error('Attendance marking requires Attendance permission.');
        return;
      }
      const matchedStudent = students.find((s) => {
        const first = s.full_name.toLowerCase().split(' ')[0];
        return cmd.includes(s.full_name.toLowerCase()) || (first.length >= 3 && cmd.includes(first));
      });
      if (matchedStudent && activeTuition) {
        const slot = detectActiveSession(activeTuition.sessions_offered);
        const ok = await markAttendance({
          studentId: matchedStudent.id,
          date: getTodayISO(),
          session: slot,
          status,
        });
        if (ok) {
          toast.success(
            `Voice Command Executed: Marked ${matchedStudent.full_name} as ${status.toUpperCase()} (${slot})`
          );
        }
        return;
      }
    }

    toast.info(`Heard "${raw}" — try "Mark Aarav absent", "Show unpaid fees", or "Open homework".`);
  };

  const handleMicClick = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setManualOpen((v) => !v);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setListening(true);

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        setListening(false);
        if (transcript) executeVoiceCommand(transcript);
      };
      rec.onerror = () => {
        setListening(false);
        setManualOpen(true);
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
      setManualOpen(true);
    }
  };

  return (
    <div className="fixed bottom-24 lg:bottom-6 right-4 sm:right-6 z-40 flex flex-col items-end gap-2">
      {manualOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeVoiceCommand(commandText);
            setCommandText('');
            setManualOpen(false);
          }}
          className="w-72 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3 shadow-editorial space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5" /> Voice / Quick Command
            </span>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="text-[#765F66] hover:text-[#BE123C] dark:text-rose-200/60 dark:hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <input
            type="text"
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            placeholder='e.g. "Show unpaid fees"'
            className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
          />
          <div className="flex flex-wrap gap-1">
            {['Show unpaid fees', 'Open homework', 'Mark Aarav absent'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  executeVoiceCommand(sample);
                  setManualOpen(false);
                }}
                className="rounded-lg bg-[#FFF1F2]/70 dark:bg-[#260912] px-2 py-1 text-[10px] font-medium text-[#5E454C] dark:text-rose-200/85 hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/30 cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setManualOpen((v) => !v)}
          title="Type quick voice command"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] shadow-editorial hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
          Voice Command
        </button>
        <button
          type="button"
          onClick={handleMicClick}
          aria-label="Voice to Action"
          title='Speak command: "Mark Aarav absent", "Show unpaid fees", "Open homework"'
          className={`inline-flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg transition-transform hover:scale-105 cursor-pointer ${
            listening
              ? 'bg-[#9F1239] ring-4 ring-[#FDA4AF]/40 animate-pulse'
              : 'bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] shadow-sm'
          }`}
        >
          {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
      </div>
    </div>
  );
}
