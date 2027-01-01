'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Lock,
  Megaphone,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PushNotificationBanner } from '@/components/pwa/PushNotificationBanner';
import { Modal } from '@/components/ui/Modal';
import { SquashToggle } from '@/components/ui/SquashToggle';
import { useClassora } from '@/lib/data-provider';

export default function TutorMessagesPage() {
  const {
    activeTuition,
    students,
    tuitionParents,
    portalMessages,
    sendPortalMessage,
    markPortalMessagesRead,
    canAccess,
  } = useClassora();
  const canMessages = canAccess('messages');

  const [selectedThreadKey, setSelectedThreadKey] = useState<'system' | string>('system');
  const [replyTitle, setReplyTitle] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [replyImportant, setReplyImportant] = useState(false);
  const [sending, setSending] = useState(false);

  // Broadcast modal state
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastScope, setBroadcastScope] = useState<'all_parents' | 'level' | 'single'>('all_parents');
  const [broadcastLevel, setBroadcastLevel] = useState('');
  const [broadcastParentId, setBroadcastParentId] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastImportant, setBroadcastImportant] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const lastScrolledThreadRef = useRef<string | null>(null);

  const systemMessages = useMemo(
    () =>
      portalMessages
        .filter((m) => m.sender_role === 'system' || m.parent_id === null)
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [portalMessages]
  );

  const unreadSystemCount = useMemo(
    () => systemMessages.filter((m) => !m.is_read_by_tutor).length,
    [systemMessages]
  );

  const parentThreads = useMemo(() => {
    return tuitionParents
      .map((par) => {
        const msgs = portalMessages
          .filter((m) => m.parent_id === par.id)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        const kids = students.filter((s) => s.is_active && s.parent_id === par.id);
        const unread = msgs.filter((m) => !m.is_read_by_tutor).length;
        const lastMsg = msgs[msgs.length - 1] ?? null;
        return { parent: par, kids, msgs, unread, lastMsg };
      })
      .sort((a, b) => {
        if (a.unread !== b.unread) return b.unread - a.unread;
        return (b.lastMsg?.created_at ?? '').localeCompare(a.lastMsg?.created_at ?? '');
      });
  }, [tuitionParents, students, portalMessages]);

  useEffect(() => {
    if (selectedThreadKey === 'system' && systemMessages.length === 0 && parentThreads.length > 0) {
      setSelectedThreadKey(parentThreads[0].parent.id);
    }
  }, [selectedThreadKey, systemMessages.length, parentThreads]);

  useEffect(() => {
    if (!selectedThreadKey) return;
    if (selectedThreadKey === 'system') {
      if (unreadSystemCount > 0) {
        markPortalMessagesRead({ includeSystem: true });
      }
      return;
    }
    const thread = parentThreads.find((t) => t.parent.id === selectedThreadKey);
    if (thread && thread.unread > 0) {
      markPortalMessagesRead({ parentId: selectedThreadKey });
    }
  }, [selectedThreadKey, unreadSystemCount, parentThreads, markPortalMessagesRead]);

  const activeParentThread = useMemo(
    () => parentThreads.find((t) => t.parent.id === selectedThreadKey) ?? null,
    [parentThreads, selectedThreadKey]
  );

  const handleChatScroll = () => {
    const box = chatScrollRef.current;
    if (!box) return;
    isNearBottomRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 72;
  };

  const activeThreadMsgCount = activeParentThread?.msgs.length ?? 0;
  useEffect(() => {
    const threadChanged = lastScrolledThreadRef.current !== selectedThreadKey;
    if (threadChanged) {
      lastScrolledThreadRef.current = selectedThreadKey;
      isNearBottomRef.current = true;
    }
    const box = chatScrollRef.current;
    if (!box) return;
    if (threadChanged || isNearBottomRef.current) {
      box.scrollTop = box.scrollHeight;
    }
  }, [selectedThreadKey, activeThreadMsgCount]);

  const handleSendThreadReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeParentThread) return;
    setSending(true);
    const res = await sendPortalMessage({
      parentIds: [activeParentThread.parent.id],
      studentId: activeParentThread.kids[0]?.id ?? null,
      title: replyTitle,
      body: replyBody,
      isImportant: replyImportant,
    });
    setSending(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not send message.');
      return;
    }
    setReplyTitle('');
    setReplyBody('');
    setReplyImportant(false);
    toast.success(`Sent message to ${activeParentThread.parent.full_name}!`);
  };

  const handleBroadcastSend = async (e: React.FormEvent) => {
    e.preventDefault();
    let targetIds: string[] = [];

    if (broadcastScope === 'all_parents') {
      targetIds = tuitionParents.map((p) => p.id);
    } else if (broadcastScope === 'level') {
      const targetLvl = broadcastLevel || activeTuition?.levels_offered[0] || '';
      const idsForLevel = students
        .filter((s) => s.is_active && s.level === targetLvl && s.parent_id)
        .map((s) => s.parent_id as string);
      targetIds = Array.from(new Set(idsForLevel));
    } else if (broadcastScope === 'single' && broadcastParentId) {
      targetIds = [broadcastParentId];
    }

    if (targetIds.length === 0) {
      toast.error('No registered Parent Portal accounts matched this audience yet.');
      return;
    }

    setSending(true);
    const res = await sendPortalMessage({
      parentIds: targetIds,
      title: broadcastTitle,
      body: broadcastBody,
      isImportant: broadcastImportant,
    });
    setSending(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not send broadcast.');
      return;
    }

    toast.success(`Delivered to ${res.sentCount} parent inbox(es)!`);
    setBroadcastOpen(false);
    setBroadcastTitle('');
    setBroadcastBody('');
    setBroadcastImportant(false);
    if (targetIds[0]) setSelectedThreadKey(targetIds[0]);
  };

  if (!canMessages) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Parent Inbox Restricted</h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Your Co-Teacher account does not have Parent Inbox &amp; Alerts permission.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                Parent Messages &amp; Alerts
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#059669] dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                Live Sync
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Send reminders or <strong>! Important</strong> notices directly to parents&apos; portals — updates appear live without refreshing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setBroadcastLevel(activeTuition?.levels_offered[0] ?? '');
              setBroadcastParentId(tuitionParents[0]?.id ?? '');
              setBroadcastOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer w-fit"
          >
            <Megaphone className="h-4 w-4" /> New Message / Broadcast
          </button>
        </div>

        <PushNotificationBanner />

        <div className="grid gap-5 lg:grid-cols-12 min-w-0">
          {/* Left Threads Column */}
          <div className="min-w-0 overflow-hidden lg:col-span-4 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3 space-y-2 shadow-editorial h-fit">
            <p className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
              Conversations
            </p>

            {systemMessages.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedThreadKey('system')}
                className={`w-full rounded-xl p-3 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  selectedThreadKey === 'system'
                    ? 'bg-[#FFF1F2] dark:bg-rose-950/50 border border-[#FECDD3] dark:border-rose-800'
                    : 'hover:bg-[#FAF5F5] dark:hover:bg-[#260912] border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <ShieldAlert className="h-4 w-4 text-[#BE123C] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#BE123C] dark:text-rose-200 truncate">
                      Unlink &amp; System Alerts
                    </p>
                    <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 truncate">
                      {systemMessages[systemMessages.length - 1]?.body}
                    </p>
                  </div>
                </div>
                {unreadSystemCount > 0 && (
                  <span className="rounded-md bg-[#BE123C] px-1.5 py-0.5 text-[10px] font-mono-num font-bold text-white">
                    {unreadSystemCount}
                  </span>
                )}
              </button>
            )}

            {parentThreads.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#5E454C] dark:text-rose-200/75 space-y-1">
                <p>No parents joined the Parent Portal yet.</p>
                <Link href="/tutor/parents" className="text-[#BE123C] dark:text-[#FDA4AF] font-semibold hover:underline inline-block">
                  View Parents &amp; Invite Links →
                </Link>
              </div>
            ) : (
              parentThreads.map(({ parent, kids, lastMsg, unread }) => (
                <button
                  key={parent.id}
                  type="button"
                  onClick={() => setSelectedThreadKey(parent.id)}
                  className={`w-full rounded-xl p-3 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selectedThreadKey === parent.id
                      ? 'bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20'
                      : 'hover:bg-[#FAF5F5] dark:hover:bg-[#260912] border border-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4] truncate">
                      {parent.full_name}
                    </p>
                    <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 truncate">
                      {kids.length
                        ? kids.map((k) => `${k.full_name} (${k.level})`).join(', ')
                        : parent.phone}
                    </p>
                    {lastMsg && (
                      <p className="text-[11px] text-[#765F66] dark:text-rose-200/60 truncate mt-0.5">
                        {lastMsg.is_important ? '! IMPORTANT · ' : ''}
                        {lastMsg.body}
                      </p>
                    )}
                  </div>
                  {unread > 0 && (
                    <span className="rounded-md bg-[#BE123C] dark:bg-[#E11D48] px-1.5 py-0.5 text-[10px] font-mono-num font-bold text-white shrink-0">
                      {unread}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          {/* Right Conversation Thread */}
          <div className="min-w-0 overflow-hidden lg:col-span-8 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 sm:p-5 shadow-editorial flex flex-col min-h-[420px]">
            {selectedThreadKey === 'system' ? (
              <div className="space-y-4">
                <div className="border-b border-rose-950/10 dark:border-rose-200/10 pb-3">
                  <h2 className="text-base font-bold text-[#BE123C] dark:text-rose-200 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4" />
                    Parent Unlink &amp; System Alerts
                  </h2>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                    Triggered automatically if a parent marks a child as &ldquo;Not my child&rdquo; due to a phone typo.
                  </p>
                </div>

                {systemMessages.length === 0 ? (
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-8 text-center">No system alerts right now.</p>
                ) : (
                  <div className="space-y-3">
                    {systemMessages.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2]/70 dark:bg-rose-950/30 p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#BE123C] dark:text-rose-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C]" />
                            IMPORTANT
                          </span>
                          <span className="text-[11px] font-mono-num text-[#5E454C] dark:text-rose-200/75">
                            {new Date(m.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[#1B0D11] dark:text-[#FDF2F4]">{m.title}</p>
                        <p className="text-xs text-[#1B0D11] dark:text-rose-100 leading-relaxed">
                          {m.body}
                        </p>
                        <Link
                          href="/tutor/students?link=unlinked"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#BE123C] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Fix Parent Phone in Students →
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : !activeParentThread ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2 text-[#5E454C] dark:text-rose-200/75">
                <MessageSquare className="h-8 w-8 text-[#BE123C] dark:text-[#FDA4AF]" />
                <p className="font-semibold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                  Select a Parent or Start a Broadcast
                </p>
                <p className="text-xs max-w-sm">
                  Message parents directly inside BatchFlow with optional <strong>! Important</strong> alerts.
                </p>
              </div>
            ) : (
              <>
                <div className="border-b border-rose-950/10 dark:border-rose-200/10 pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                      {activeParentThread.parent.full_name}
                    </h2>
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                      {activeParentThread.kids.length
                        ? activeParentThread.kids.map((k) => `${k.full_name} (${k.level})`).join(' · ')
                        : 'No child linked yet'}{' '}
                      · <span className="font-mono-num">{activeParentThread.parent.phone}</span>
                    </p>
                  </div>
                </div>

                <div
                  ref={chatScrollRef}
                  onScroll={handleChatScroll}
                  className="flex-1 py-4 space-y-3 overflow-y-auto max-h-[380px]"
                >
                  {activeParentThread.msgs.length === 0 ? (
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75 text-center py-8">
                      No messages yet with {activeParentThread.parent.full_name}. Send your first message below!
                    </p>
                  ) : (
                    activeParentThread.msgs.map((msg) => {
                      const isTutorSender = msg.sender_role === 'tutor';
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-2xl p-3.5 text-xs max-w-[90%] space-y-1.5 ${
                            isTutorSender ? 'ml-auto' : 'mr-auto'
                          } ${
                            msg.is_important
                              ? 'border-2 border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2]/75 dark:bg-rose-950/40'
                              : isTutorSender
                                ? 'bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20'
                                : 'bg-[#FAF5F5] dark:bg-[#140409] border border-rose-950/15 dark:border-rose-200/15'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                                {isTutorSender ? 'You (Tutor)' : msg.sender_name}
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
                            <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">{msg.title}</p>
                          )}
                          <p className="text-[#1B0D11] dark:text-rose-100 whitespace-pre-wrap break-words leading-relaxed">
                            {msg.body}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSendThreadReply}
                  className="pt-3 border-t border-rose-950/10 dark:border-rose-200/10 space-y-2.5"
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={replyTitle}
                      onChange={(e) => setReplyTitle(e.target.value)}
                      placeholder="Optional subject (e.g., Fee Reminder)"
                      className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                    />
                    <div
                      className={`inline-flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
                        replyImportant
                          ? 'border-[#FECDD3] bg-[#FFF1F2] dark:border-rose-800 dark:bg-rose-950/40 text-[#BE123C] dark:text-rose-300'
                          : 'border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] text-[#5E454C] dark:text-rose-200/80'
                      }`}
                    >
                      <SquashToggle
                        checked={replyImportant}
                        onCheckedChange={setReplyImportant}
                        label="Mark as ! Important"
                        size="sm"
                        tone="ruby"
                        className="w-full justify-between"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2 min-w-0">
                    <textarea
                      rows={2}
                      required
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder={`Write message to ${activeParentThread.parent.full_name}...`}
                      className="flex-1 min-w-0 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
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
              </>
            )}
          </div>
        </div>
      </div>

      {/* Broadcast / New Message Modal */}
      <Modal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        title="Send Notice / Message to Parents"
        subtitle="Recipients see messages in their Parent Portal & get a phone notification if push is enabled"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleBroadcastSend} className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              { id: 'all_parents' as const, label: `All Parents (${tuitionParents.length})` },
              { id: 'level' as const, label: 'By Level / Batch' },
              { id: 'single' as const, label: 'Single Parent' },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setBroadcastScope(sc.id)}
                className={`rounded-xl py-2 px-2 font-semibold border cursor-pointer ${
                  broadcastScope === sc.id
                    ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C] dark:border-[#E11D48] dark:bg-[#BE123C]/20 dark:text-[#FDA4AF]'
                    : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/75'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>

          {broadcastScope === 'level' && (
            <div>
              <label className="block text-xs font-semibold mb-1">Select Batch / Level</label>
              <select
                value={broadcastLevel}
                onChange={(e) => setBroadcastLevel(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                {(activeTuition?.levels_offered ?? []).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          )}

          {broadcastScope === 'single' && (
            <div>
              <label className="block text-xs font-semibold mb-1">Select Parent</label>
              <select
                value={broadcastParentId}
                onChange={(e) => setBroadcastParentId(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                {tuitionParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.phone})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">Title / Subject (Optional)</label>
            <input
              type="text"
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              placeholder="e.g., Holiday Notice, Fee Due Reminder, Extra Class"
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Message *</label>
            <textarea
              rows={3}
              required
              value={broadcastBody}
              onChange={(e) => setBroadcastBody(e.target.value)}
              placeholder="Type your notice or reminder..."
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
          </div>

          <label className="flex items-center justify-between rounded-xl border border-[#FECDD3] dark:border-rose-900/60 bg-[#FFF1F2]/60 dark:bg-rose-950/20 p-3 cursor-pointer">
            <div>
              <p className="text-xs font-bold text-[#BE123C] dark:text-rose-300">
                Mark as ! Important
              </p>
              <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                Flags the phone alert &amp; message card as priority (leave off for regular notices)
              </p>
            </div>
            <SquashToggle
              checked={broadcastImportant}
              onCheckedChange={setBroadcastImportant}
              label="Mark broadcast as important"
              size="sm"
              tone="ruby"
            />
          </label>

          <button
            type="submit"
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {sending ? 'Sending...' : 'Send Message & Notify'}
          </button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
