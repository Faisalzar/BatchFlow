'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit2,
  Lock,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { Modal } from '@/components/ui/Modal';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import {
  createEmptyStaffPermissions,
  isPrimaryTuitionOwner,
  STAFF_PERMISSION_LIST,
  STAFF_ROLE_PRESETS,
} from '@/lib/staff-permissions';
import { Profile, StaffPermissionKey, StaffPermissions } from '@/types/database';

export function StaffManagementCard() {
  const {
    currentUser,
    activeTuition,
    staffMembers,
    staffInvites,
    createStaffMember,
    updateStaffMember,
    removeStaffOrInvite,
  } = useClassora();

  const isOwner = isPrimaryTuitionOwner(currentUser, activeTuition);

  const [addOpen, setAddOpen] = useState(false);
  const [createMode, setCreateMode] = useState<'invite_link' | 'direct_account'>('direct_account');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [staffTitle, setStaffTitle] = useState(STAFF_ROLE_PRESETS.co_teacher.title);
  const [permissions, setPermissions] = useState<StaffPermissions>({
    ...STAFF_ROLE_PRESETS.co_teacher.permissions,
  });
  const [saving, setSaving] = useState(false);

  const [editingStaff, setEditingStaff] = useState<Profile | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPerms, setEditPerms] = useState<StaffPermissions>(createEmptyStaffPermissions());
  const [savingEdit, setSavingEdit] = useState(false);

  if (!isOwner) return null;

  const applyPreset = (key: keyof typeof STAFF_ROLE_PRESETS) => {
    const preset = STAFF_ROLE_PRESETS[key];
    setStaffTitle(preset.title);
    setPermissions({ ...preset.permissions });
  };

  const togglePermission = (
    setter: React.Dispatch<React.SetStateAction<StaffPermissions>>,
    key: StaffPermissionKey
  ) => {
    setter((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMode === 'direct_account') {
      if (!fullName.trim() || !email.trim()) {
        toast.error('Enter Co-Teacher name and email.');
        return;
      }
      const pwErr = getFirstPasswordError(password);
      if (pwErr) {
        toast.error(pwErr);
        return;
      }
    }

    setSaving(true);
    const res = await createStaffMember({
      mode: createMode,
      fullName,
      email,
      phone,
      password: createMode === 'direct_account' ? password : undefined,
      staffTitle,
      permissions,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error || 'Could not add co-teacher.');
      return;
    }

    if (res.invite) {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const inviteUrl = `${origin}/join-staff/${res.invite.invite_token}`;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(inviteUrl).catch(() => null);
      }
      toast.success('Co-Teacher Invite Link generated and copied to clipboard!');
    } else {
      toast.success(
        `Created Co-Teacher account for ${fullName}! Share their email & password so they can sign in.`
      );
    }

    setAddOpen(false);
    setFullName('');
    setEmail('');
    setPhone('');
    setPassword('');
  };

  const openEditStaff = (staff: Profile) => {
    setEditingStaff(staff);
    setEditTitle(staff.staff_title || 'Co-Teacher');
    const base = createEmptyStaffPermissions();
    for (const p of STAFF_PERMISSION_LIST) {
      base[p.key] = Boolean(staff.staff_permissions?.[p.key]);
    }
    setEditPerms(base);
  };

  const handleSaveStaffEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setSavingEdit(true);
    const res = await updateStaffMember({
      staffId: editingStaff.id,
      staffTitle: editTitle,
      permissions: editPerms,
    });
    setSavingEdit(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not save staff permissions.');
      return;
    }
    toast.success(`Updated permissions for ${editingStaff.full_name}!`);
    setEditingStaff(null);
  };

  return (
    <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-6 space-y-5 shadow-editorial">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1B0D11] dark:text-white flex items-center gap-2">
            <Users className="h-5 w-5 text-[#BE123C] dark:text-[#FDA4AF]" /> Co-Teachers &amp; Assistant Accounts
          </h2>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
            Delegate Attendance, QR Door Check-In, Homework &amp; Notes Vault to faculty — while keeping Fee Income, Installments &amp; Profit hidden by default.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer shrink-0 w-fit transition-colors"
        >
          <UserPlus className="h-4 w-4" /> Add Co-Teacher / Assistant
        </button>
      </div>

      {/* Staff Roster */}
      {staffMembers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-rose-950/20 dark:border-rose-200/15 p-6 text-center space-y-1.5">
          <ShieldCheck className="h-7 w-7 text-[#059669] mx-auto" />
          <p className="text-sm font-semibold text-[#1B0D11] dark:text-white">
            No Co-Teachers Added Yet
          </p>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
            Create an assistant account with custom tab permissions so they can take attendance without seeing monthly revenue.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {staffMembers.map((staff) => {
            const granted = STAFF_PERMISSION_LIST.filter(
              (p) => Boolean(staff.staff_permissions?.[p.key])
            );
            const active = staff.staff_active !== false;
            return (
              <div
                key={staff.id}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#1B0D11] dark:text-white">
                      {staff.full_name}
                    </span>
                    <span className="rounded-md bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                      {staff.staff_title || 'Co-Teacher'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                        active
                          ? 'text-[#059669] dark:text-emerald-300'
                          : 'text-[#B45309] dark:text-amber-300'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          active ? 'bg-[#059669]' : 'bg-[#B45309]'
                        }`}
                      />
                      {active ? 'Active' : 'Paused'}
                    </span>
                    {!staff.staff_permissions?.fees && !staff.staff_permissions?.expenses && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-[#260912] border border-rose-950/15 dark:border-rose-200/15 px-2 py-0.5 text-[10px] font-semibold text-[#5E454C] dark:text-rose-200/80">
                        <Lock className="h-2.5 w-2.5 text-[#059669]" /> Fees Hidden
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                    {staff.email} {staff.phone ? `· ${staff.phone}` : ''}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {granted.map((perm) => (
                      <span
                        key={perm.key}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-medium border ${
                          perm.sensitive
                            ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                            : 'bg-white dark:bg-[#19050B] border-rose-950/12 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                        }`}
                      >
                        {perm.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditStaff(staff)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-2.5 py-1.5 text-xs font-semibold hover:border-[#BE123C] cursor-pointer"
                  >
                    <Edit2 className="h-3 w-3" /> Permissions
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateStaffMember({ staffId: staff.id, staffActive: !active }).then(
                        (r) =>
                          r.ok &&
                          toast.info(
                            active
                              ? `Paused access for ${staff.full_name}`
                              : `Reactivated ${staff.full_name}`
                          )
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-xs font-semibold text-[#B45309] cursor-pointer"
                  >
                    {active ? <PauseCircle className="h-3.5 w-3.5" /> : <PlayCircle className="h-3.5 w-3.5" />}
                    {active ? 'Pause' : 'Resume'}
                  </button>
                  <DeleteHoldButton
                    size="xs"
                    label="Delete"
                    doneLabel="Removed"
                    onConfirmDelete={() =>
                      void removeStaffOrInvite({ staffId: staff.id }).then(
                        (r) => r.ok && toast.info(`Removed ${staff.full_name} from workspace`)
                      )
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pending Invite Links */}
      {staffInvites.filter((inv) => !inv.accepted_at).length > 0 && (
        <div className="space-y-2 pt-2 border-t border-rose-950/10 dark:border-rose-200/10">
          <p className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Pending Staff Invite Links</p>
          {staffInvites
            .filter((inv) => !inv.accepted_at)
            .map((inv) => {
              const url =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/join-staff/${inv.invite_token}`
                  : `/join-staff/${inv.invite_token}`;
              return (
                <div
                  key={inv.id}
                  className="rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/70 dark:bg-[#260912]/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#1B0D11] dark:text-white">
                      {inv.full_name || 'Open Invite'} ({inv.staff_title})
                    </p>
                    <p className="font-mono-num text-[11px] text-[#BE123C] dark:text-[#FDA4AF]">
                      {inv.email || 'Any invited email'} · Token: {inv.invite_token}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(url);
                        toast.success('Copied staff invite link!');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Copy className="h-3 w-3" /> Copy Link
                    </button>
                    <DeleteHoldButton
                      size="xs"
                      label="Delete"
                      doneLabel="Revoked"
                      onConfirmDelete={() => void removeStaffOrInvite({ inviteId: inv.id })}
                    />
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Add Co-Teacher Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Co-Teacher or Assistant"
        subtitle="Fees & Expenses are unchecked by default for privacy"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleAddStaff} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#FAF5F5] dark:bg-[#140409] border border-rose-950/10 dark:border-rose-200/10 p-1">
            <button
              type="button"
              onClick={() => setCreateMode('direct_account')}
              className={`rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                createMode === 'direct_account'
                  ? 'bg-white dark:bg-[#260912] text-[#BE123C] dark:text-[#FDA4AF] shadow-sm'
                  : 'text-[#5E454C] dark:text-rose-200/70'
              }`}
            >
              Create Login Now
            </button>
            <button
              type="button"
              onClick={() => setCreateMode('invite_link')}
              className={`rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                createMode === 'invite_link'
                  ? 'bg-white dark:bg-[#260912] text-[#BE123C] dark:text-[#FDA4AF] shadow-sm'
                  : 'text-[#5E454C] dark:text-rose-200/70'
              }`}
            >
              Generate Invite Link
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">
                Co-Teacher Name {createMode === 'direct_account' ? '*' : '(Optional)'}
              </label>
              <input
                required={createMode === 'direct_account'}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Prof. Neha Kulkarni"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Role Title *</label>
              <input
                required
                value={staffTitle}
                onChange={(e) => setStaffTitle(e.target.value)}
                placeholder="Subject Co-Teacher"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">
                Email {createMode === 'direct_account' ? '*' : '(Optional lock)'}
              </label>
              <input
                type="email"
                required={createMode === 'direct_account'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@example.com"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Mobile (Optional)</label>
              <input
                type="tel"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9876543210"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          {createMode === 'direct_account' && (
            <StrongPasswordField
              label="Set Initial Password *"
              value={password}
              onChange={setPassword}
            />
          )}

          {/* Presets */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Quick Role Presets:</p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(STAFF_ROLE_PRESETS) as Array<keyof typeof STAFF_ROLE_PRESETS>).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => applyPreset(k)}
                  className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-2.5 py-1 text-[11px] font-semibold hover:border-[#BE123C] cursor-pointer"
                >
                  {STAFF_ROLE_PRESETS[k].label}
                </button>
              ))}
            </div>
          </div>

          {/* Checkboxes */}
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {STAFF_PERMISSION_LIST.map((p) => {
              const checked = Boolean(permissions[p.key]);
              return (
                <label
                  key={p.key}
                  className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer ${
                    checked
                      ? p.sensitive
                        ? 'border-[#FDE68A] bg-[#FFFBEB]/60 dark:bg-amber-950/30'
                        : 'border-[#FECDD3] bg-[#FFF1F2]/75 dark:border-rose-300/20 dark:bg-[#BE123C]/15'
                      : 'border-rose-950/15 dark:border-rose-200/15'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePermission(setPermissions, p.key)}
                    className="mt-0.5 accent-[#BE123C]"
                  />
                  <div>
                    <p className="font-semibold text-[#1B0D11] dark:text-white">
                      {p.label}{' '}
                      {p.sensitive && (
                        <span className="text-[10px] font-semibold text-[#B45309]">(Sensitive Financial/Owner)</span>
                      )}
                    </p>
                    <p className="text-[#5E454C] dark:text-rose-200/75">{p.description}</p>
                  </div>
                </label>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50 transition-colors"
          >
            {saving
              ? 'Processing...'
              : createMode === 'direct_account'
                ? 'Create Co-Teacher Login'
                : 'Generate & Copy Invite Link'}
          </button>
        </form>
      </Modal>

      {/* Edit Existing Staff Permissions Modal */}
      <Modal
        open={Boolean(editingStaff)}
        onClose={() => setEditingStaff(null)}
        title={`Edit Permissions · ${editingStaff?.full_name ?? ''}`}
        subtitle="Changes take effect immediately on reload / next request"
        maxWidthClass="max-w-xl"
      >
        {editingStaff && (
          <form onSubmit={handleSaveStaffEdit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Role Title</label>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {STAFF_PERMISSION_LIST.map((p) => {
                const checked = Boolean(editPerms[p.key]);
                return (
                  <label
                    key={p.key}
                    className="flex items-start gap-2.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-2.5 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermission(setEditPerms, p.key)}
                      className="mt-0.5 accent-[#BE123C]"
                    />
                    <div>
                      <p className="font-semibold text-[#1B0D11] dark:text-white">{p.label}</p>
                      <p className="text-[#5E454C] dark:text-rose-200/75">{p.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={savingEdit}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingEdit ? 'Saving...' : 'Save Permissions'}
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
