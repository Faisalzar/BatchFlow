'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { PushNotificationBanner } from '@/components/pwa/PushNotificationBanner';
import { useClassora } from '@/lib/data-provider';

export default function ParentMessagesPage() {
  const {
    currentUser,
    activeTuition,
    activeChild,
    portalMessages,
    sendPortalMessage,
    markPortalMessagesRead,
  } = useClassora();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isImportant, setIsImportant] = useState(false);
  const [sending, setSending] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const hasInitialScrolledRef = useRef(false);

  const myMessages = useMemo(() => {
    if (!currentUser) return [];
    return portalMessages
      .filter((m) => m.parent_id === currentUser.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [portalMessages, currentUser]);

  const unreadCount = useMemo(
    () => myMessages.filter((m) => !m.is_read_by_parent).length,
    [myMessages]
  );

  useEffect(() => {
    if (unreadCount > 0) {
      markPortalMessagesRead();
    }
  }, [unreadCount, markPortalMessagesRead]);

  const handleChatScroll = () => {
    const box = chatScrollRef.current;
    if (!box) return;
    isNearBottomRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 72;
  };

  useEffect(() => {
    const box = chatScrollRef.current;
    if (!box || myMessages.length === 0) return;
    if (!hasInitialScrolledRef.current || isNearBottomRef.current) {
      box.scrollTop = box.scrollHeight;
      hasInitialScrolledRef.current = true;
    }
  }, [myMessages.length]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSending(true);
    const res = await sendPortalMessage({
      parentIds: [currentUser.id],
      studentId: activeChild?.id ?? null,
      title,
      body,
      isImportant,
    });
    setSending(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not send message to tutor.');
      return;
    }
    setTitle('');
    setBody('');
    setIsImportant(false);
    toast.success(`Message sent to ${activeTuition?.name ?? 'your tutor'}!`);
  };

  return (
    <DashboardShell role="parent">
      <div className="space-y-5">
        <SiblingSwitcher />

        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Messages from {activeTuition?.name ?? 'Your Tutor'}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#059669] dark:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
              Live Sync
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
            Receive reminders, urgent <strong>! Important</strong> notices, and reply live without refreshing.
          </p>
        </div>

        <PushNotificationBanner />

        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 sm:p-5 shadow-editorial space-y-4">
          {myMessages.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-[#5E454C] dark:text-rose-200/75">
              <MessageSquare className="h-8 w-8 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
              <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                No Messages Yet
              </p>
              <p className="text-xs max-w-sm mx-auto">
                Messages and fee or batch updates from {activeTuition?.name} will appear here. You can also message your tutor below.
              </p>
            </div>
          ) : (
            <div
              ref={chatScrollRef}
              onScroll={handleChatScroll}
              className="space-y-3 max-h-[420px] overflow-y-auto pr-1"
            >
              {myMessages.map((msg) => {
                const isParentSender = msg.sender_role === 'parent';
                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3.5 sm:p-4 text-xs sm:text-sm max-w-[92%] space-y-1.5 ${
                      isParentSender ? 'ml-auto' : 'mr-auto'
                    } ${
                      msg.is_important
                        ? 'border-2 border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2]/75 dark:bg-rose-950/40'
                        : isParentSender
                          ? 'bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20'
                          : 'bg-[#FAF5F5] dark:bg-[#140409] border border-rose-950/15 dark:border-rose-200/15'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#1B0D11] dark:text-[#FDF2F4] text-xs">
                          {isParentSender ? 'You' : `${msg.sender_name || activeTuition?.name || 'Tutor'}`}
                        </span>
                        {msg.is_important && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#BE123C] dark:text-rose-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C]" />
                            IMPORTANT
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono-num text-[#5E454C] dark:text-rose-200/70">
                        {new Date(msg.created_at).toLocaleString()}
                      </span>
                    </div>
                    {msg.title && (
                      <p className="font-semibold text-xs sm:text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                        {msg.title}
                      </p>
                    )}
                    <p className="text-xs sm:text-sm text-[#1B0D11] dark:text-rose-100 whitespace-pre-wrap leading-relaxed">
                      {msg.body}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          <form
            onSubmit={handleSendReply}
            className="pt-4 border-t border-rose-950/10 dark:border-rose-200/10 space-y-3"
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Subject (Optional — e.g., Leave Today)"
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
              <label
                className={`inline-flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                  isImportant
                    ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] dark:border-rose-400/30 dark:bg-[#BE123C]/20 dark:text-[#FDA4AF]'
                    : 'border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                <span>Mark as ! Important</span>
                <input
                  type="checkbox"
                  checked={isImportant}
                  onChange={(e) => setIsImportant(e.target.checked)}
                  className="h-4 w-4 accent-[#BE123C]"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <textarea
                rows={2}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={`Write a message to ${activeTuition?.name ?? 'your tutor'}...`}
                className="flex-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs sm:text-sm font-semibold text-white shrink-0 disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </DashboardShell>
  );
}
