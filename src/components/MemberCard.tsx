import React from 'react';
import { ShieldAlert, UserCog, ChefHat, Crown } from 'lucide-react';
import { HouseholdMember } from '../types';
import { useApp } from '../context/AppContext';

interface MemberCardProps {
  member: HouseholdMember;
  isAdmin: boolean;
  onEditMember: (member: HouseholdMember) => void;
  onChangeRole: (member: HouseholdMember) => void;
}

export const MemberCard: React.FC<MemberCardProps> = ({
  member,
  isAdmin,
  onEditMember,
  onChangeRole,
}) => {
  const { t } = useApp();

  const roleLabel =
    member.role === 'admin' && member.isCook
      ? t.roles.adminAndCook
      : member.role === 'admin'
        ? t.roles.admin
        : member.role === 'cook'
          ? t.roles.cook
          : t.roles.member;

  const allPrefs = [
    ...(member.todayPreferences?.breakfast || []),
    ...(member.todayPreferences?.lunch || []),
    ...(member.todayPreferences?.dinner || []),
  ];

  return (
    <div className="bg-white rounded-2xl border border-[#E5DDD0] p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#F3EDE2] text-[#C86D51] font-bold text-base flex items-center justify-center shrink-0">
            {member.displayName.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h3 className="font-bold text-[#2C2A29] text-base">{member.displayName}</h3>
            <p className="text-xs text-[#6B6560]">@{member.username}</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${
            member.role === 'admin'
              ? 'bg-[#C86D51]/12 text-[#A85339] border-[#C86D51]/30'
              : member.role === 'cook'
                ? 'bg-[#E9F0EA] text-[#3F5C44] border-[#C6D9C9]'
                : 'bg-[#F3EDE2] text-[#6B6560] border-[#E5DDD0]'
          }`}
        >
          {member.role === 'admin' ? (
            <Crown className="w-3.5 h-3.5" />
          ) : member.role === 'cook' ? (
            <ChefHat className="w-3.5 h-3.5" />
          ) : null}
          {roleLabel}
        </span>
      </div>

      <div className="text-xs space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-[#6B6560]">{t.people.allergiesLabel}:</span>
          {member.allergies.length > 0 ? (
            member.allergies.map((a) => (
              <span
                key={a}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FCECE9] text-[#B84A39] border border-[#E8BEB6] font-medium"
              >
                <ShieldAlert className="w-3 h-3" />
                {a}
              </span>
            ))
          ) : (
            <span className="text-[#6B6560]">{t.people.noAllergies}</span>
          )}
        </div>

        <div>
          <span className="font-semibold text-[#6B6560]">{t.people.todayPrefsLabel}: </span>
          <span className="text-[#2C2A29]">
            {allPrefs.length > 0 ? allPrefs.join(', ') : '—'}
          </span>
        </div>
      </div>

      {isAdmin && (
        <div className="pt-2 border-t border-[#E5DDD0] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onEditMember(member)}
            className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#F3EDE2] text-[#2C2A29] hover:bg-[#E7DEC9] transition-colors"
          >
            {t.people.editMember}
          </button>
          <button
            type="button"
            onClick={() => onChangeRole(member)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E5DDD0] text-[#2C2A29] hover:bg-[#FAF7F2] inline-flex items-center gap-1.5 transition-colors"
          >
            <UserCog className="w-3.5 h-3.5" />
            {t.people.changeRole}
          </button>
        </div>
      )}
    </div>
  );
};
