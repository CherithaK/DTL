import React from 'react';
import { Home, UtensilsCrossed, Package, Users, Settings } from 'lucide-react';
import { useApp } from '../context/AppContext';

export type NavTab = 'home' | 'meals' | 'pantry' | 'people' | 'settings';

interface BottomNavProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelect }) => {
  const { t } = useApp();

  const items: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'meals', label: t.nav.meals, icon: UtensilsCrossed },
    { id: 'pantry', label: t.nav.pantry, icon: Package },
    { id: 'people', label: t.nav.people, icon: Users },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-[#E5DDD0] md:static md:border-t-0 md:border-r md:w-64 md:min-h-screen md:flex md:flex-col md:justify-between md:p-4"
    >
      <div className="hidden md:block mb-6 px-2 pt-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#C86D51] text-white flex items-center justify-center font-bold text-lg">
            H
          </div>
          <div>
            <p className="font-bold text-lg text-[#2C2A29] leading-tight">{t.appName}</p>
            <p className="text-xs text-[#6B6560]">{t.call.kitchen}</p>
          </div>
        </div>
      </div>

      <ul className="grid grid-cols-5 md:flex md:flex-col md:gap-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-3 py-2.5 px-0.5 md:px-3.5 md:py-3 md:rounded-xl min-h-[56px] md:min-h-[48px] text-xs md:text-sm font-medium transition-colors ${
                  isActive
                    ? 'text-[#C86D51] bg-[#C86D51]/10 md:bg-[#C86D51]/12 font-semibold'
                    : 'text-[#6B6560] hover:text-[#2C2A29] hover:bg-[#F3EDE2]/60'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="max-w-full text-[11px] leading-5 md:text-sm [overflow-wrap:anywhere]">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="hidden md:block mt-auto pt-4 border-t border-[#E5DDD0] px-2">
        <p className="text-xs text-[#6B6560] leading-relaxed">{t.tagline}</p>
      </div>
    </nav>
  );
};
