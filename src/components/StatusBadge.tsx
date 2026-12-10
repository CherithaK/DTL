import React from 'react';
import { Clock, CheckCircle2, Sparkles, Utensils } from 'lucide-react';
import { PlanStatus } from '../types';
import { useApp } from '../context/AppContext';

export const StatusBadge: React.FC<{ status: PlanStatus }> = ({ status }) => {
  const { t } = useApp();

  const config: Record<
    PlanStatus,
    { label: string; classes: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    awaiting_preferences: {
      label: t.statuses.awaiting_preferences,
      classes: 'bg-[#F3EDE2] text-[#6B6560] border-[#E5DDD0]',
      icon: Clock,
    },
    preferences_submitted: {
      label: t.statuses.preferences_submitted,
      classes: 'bg-[#FBF3E4] text-[#9A631D] border-[#EAD4AE]',
      icon: Sparkles,
    },
    meal_finalised: {
      label: t.statuses.meal_finalised,
      classes: 'bg-[#C86D51]/12 text-[#A85339] border-[#C86D51]/30',
      icon: Utensils,
    },
    meal_prepared: {
      label: t.statuses.meal_prepared,
      classes: 'bg-[#E9F0EA] text-[#3F5C44] border-[#C6D9C9]',
      icon: CheckCircle2,
    },
  };

  const current = config[status] || config.awaiting_preferences;
  const Icon = current.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${current.classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{current.label}</span>
    </span>
  );
};
