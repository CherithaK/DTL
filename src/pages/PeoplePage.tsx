import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api';
import { useApp } from '../context/AppContext';
import { Household, HouseholdMember, Role } from '../types';
import { MemberCard } from '../components/MemberCard';
import { Modal } from '../components/Modal';
import { AllergySelector } from '../components/AllergySelector';

export const PeoplePage: React.FC = () => {
  const { user, t, notify } = useApp();
  const [householdInfo, setHouseholdInfo] = useState<Household | null>(null);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit Member & Allergies Modal
  const [editingMember, setEditingMember] = useState<HouseholdMember | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editAllergies, setEditAllergies] = useState<string[]>([]);

  // Change Role Modal
  const [roleMember, setRoleMember] = useState<HouseholdMember | null>(null);
  const [selectedRole, setSelectedRole] = useState<Role>('member');
  const [selectedIsCook, setSelectedIsCook] = useState(false);

  const isAdmin = user?.role === 'admin';

  const loadHousehold = useCallback(async () => {
    try {
      const data = await apiFetch<{ household: Household; members: HouseholdMember[] }>(
        '/api/households/current'
      );
      setHouseholdInfo(data.household);
      setMembers(data.members);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadHousehold();
  }, [loadHousehold]);

  const handleCopyCode = () => {
    if (!householdInfo?.joiningCode) return;
    navigator.clipboard?.writeText(householdInfo.joiningCode);
    notify('Joining code copied!', 'success');
  };

  const handleRegenerateCode = async () => {
    if (!window.confirm('Generate a new joining code? The old code will stop working.')) return;
    try {
      const res = await apiFetch<{ joiningCode: string }>('/api/households/regenerate-code', {
        method: 'POST',
      });
      setHouseholdInfo((prev) => (prev ? { ...prev, joiningCode: res.joiningCode } : prev));
      notify('New joining code generated', 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const openEditMember = (m: HouseholdMember) => {
    setEditingMember(m);
    setEditDisplayName(m.displayName);
    setEditAllergies([...m.allergies]);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    try {
      await apiFetch(`/api/households/members/${editingMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editDisplayName,
          allergies: editAllergies,
        }),
      });
      notify('Member profile updated', 'success');
      setEditingMember(null);
      await loadHousehold();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const openRoleModal = (m: HouseholdMember) => {
    setRoleMember(m);
    setSelectedRole(m.role);
    setSelectedIsCook(m.isCook);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleMember) return;
    try {
      await apiFetch(`/api/households/members/${roleMember.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: selectedRole,
          isCook: selectedRole === 'admin' ? selectedIsCook : selectedRole === 'cook',
        }),
      });
      notify('Member role updated', 'success');
      setRoleMember(null);
      await loadHousehold();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[#2C2A29]">{t.people.title}</h1>
        <p className="text-xs text-[#6B6560] mt-0.5">{householdInfo?.name}</p>
      </header>

      {/* Admin Joining Code Card */}
      {isAdmin && householdInfo?.joiningCode && (
        <div className="bg-white rounded-2xl border border-[#E5DDD0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C86D51]/12 text-[#C86D51] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#6B6560]">{t.people.joiningCodeLabel}</p>
              <p className="text-lg font-bold font-mono tracking-widest text-[#2C2A29]">
                {householdInfo.joiningCode}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#F3EDE2] hover:bg-[#E7DEC9] text-xs font-semibold text-[#2C2A29] inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
            <button
              type="button"
              onClick={handleRegenerateCode}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#E5DDD0] hover:bg-[#FAF7F2] text-xs font-semibold text-[#2C2A29] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t.people.regenerateCode}
            </button>
          </div>
        </div>
      )}

      {!isAdmin && (
        <div className="bg-[#FAF7F2] border border-[#E5DDD0] rounded-xl px-4 py-3 text-xs text-[#6B6560]">
          {t.people.cookRestrictionNote}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-[#6B6560]">{t.common.loading}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {members.map((m) => (
            <MemberCard
              key={m.id}
              member={m}
              isAdmin={isAdmin}
              onEditMember={openEditMember}
              onChangeRole={openRoleModal}
            />
          ))}
        </div>
      )}

      {/* Edit Profile & Allergies Modal */}
      <Modal
        open={editingMember !== null}
        onClose={() => setEditingMember(null)}
        title={t.people.editMember}
      >
        <form onSubmit={handleSaveMember} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#6B6560] mb-1">
              {t.onboarding.displayName}
            </label>
            <input
              type="text"
              required
              value={editDisplayName}
              onChange={(e) => setEditDisplayName(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#6B6560]">
              {t.people.allergiesLabel}
            </label>
            <AllergySelector
              selected={editAllergies}
              onChange={setEditAllergies}
              placeholder="Search or add allergies..."
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingMember(null)}
              className="flex-1 min-h-[44px] rounded-xl border border-[#E5DDD0] text-sm font-semibold"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-[#C86D51] text-white text-sm font-semibold"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Role Modal */}
      <Modal
        open={roleMember !== null}
        onClose={() => setRoleMember(null)}
        title={`Role for ${roleMember?.displayName || ''}`}
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="space-y-2">
            {(['member', 'cook', 'admin'] as Role[]).map((r) => (
              <label
                key={r}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer text-sm ${
                  selectedRole === r
                    ? 'border-[#C86D51] bg-[#C86D51]/8 font-semibold'
                    : 'border-[#E5DDD0] bg-[#FAF7F2]'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  checked={selectedRole === r}
                  onChange={() => setSelectedRole(r)}
                  className="accent-[#C86D51]"
                />
                <span>{t.roles[r]}</span>
              </label>
            ))}
          </div>

          {selectedRole === 'admin' && (
            <label className="flex items-center gap-2.5 text-sm text-[#2C2A29] cursor-pointer px-1">
              <input
                type="checkbox"
                checked={selectedIsCook}
                onChange={(e) => setSelectedIsCook(e.target.checked)}
                className="w-4 h-4 accent-[#C86D51]"
              />
              <span>{t.onboarding.alsoCook}</span>
            </label>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRoleMember(null)}
              className="flex-1 min-h-[44px] rounded-xl border border-[#E5DDD0] text-sm font-semibold"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-[#C86D51] text-white text-sm font-semibold"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
