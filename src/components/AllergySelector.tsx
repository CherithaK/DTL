import {useApp} from '../context/AppContext';
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, ShieldAlert, X } from 'lucide-react';

export const COMMON_ALLERGIES = [
  'peanuts',
  'tree nuts',
  'dairy',
  'gluten',
  'soy',
  'eggs',
  'sesame',
  'mustard',
  'shellfish',
  'fish',
  'coconut',
  'chickpeas',
  'lentils',
  'sulfites',
];

interface AllergySelectorProps {
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}

export const AllergySelector: React.FC<AllergySelectorProps> = ({
  selected,
  onChange,
  placeholder,
}) => {
  const {t} = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const cleanQuery = query.trim().toLowerCase();
  const filtered = COMMON_ALLERGIES.filter((a) => a.includes(cleanQuery));
  const canAddCustom =
    cleanQuery.length > 1 &&
    !COMMON_ALLERGIES.includes(cleanQuery) &&
    !selected.includes(cleanQuery);

  const toggleAllergy = (allergen: string) => {
    if (selected.includes(allergen)) {
      onChange(selected.filter((x) => x !== allergen));
    } else {
      onChange([...selected, allergen]);
    }
  };

  const addCustom = () => {
    if (!cleanQuery) return;
    if (!selected.includes(cleanQuery)) {
      onChange([...selected, cleanQuery]);
    }
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      {/* Trigger / Search Input */}
      <div
        onClick={() => setOpen(true)}
        className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] flex items-center gap-2 cursor-text focus-within:border-[#C86D51]"
      >
        <Search className="w-4 h-4 text-[#6B6560] shrink-0" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered.length > 0 && cleanQuery) {
                toggleAllergy(filtered[0]);
                setQuery('');
              } else if (canAddCustom) {
                addCustom();
              }
            }
          }}
          placeholder={placeholder || t.onboarding.allergyPlaceholder}
          className="flex-1 bg-transparent text-sm text-[#2C2A29] focus:outline-none py-2"
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          aria-label="Toggle allergy list"
          className="p-1 text-[#6B6560]"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Searchable Dropdown */}
      {open && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl border border-[#E5DDD0] shadow-lg max-h-52 overflow-y-auto divide-y divide-[#F3EDE2]">
          {filtered.map((allergen) => {
            const isSelected = selected.includes(allergen);
            return (
              <button
                key={allergen}
                type="button"
                onClick={() => toggleAllergy(allergen)}
                className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between hover:bg-[#FAF7F2] transition-colors ${
                  isSelected ? 'bg-[#FCECE9]/50 font-semibold text-[#B84A39]' : 'text-[#2C2A29]'
                }`}
              >
                <span className="capitalize">{allergen}</span>
                {isSelected && <Check className="w-4 h-4 text-[#B84A39]" />}
              </button>
            );
          })}

          {canAddCustom && (
            <button
              type="button"
              onClick={addCustom}
              className="w-full px-3.5 py-2.5 text-left text-sm text-[#C86D51] font-semibold flex items-center gap-2 hover:bg-[#FAF7F2]"
            >
              <Plus className="w-4 h-4" />
              <span>{t.labels.add} &ldquo;{cleanQuery}&rdquo;</span>
            </button>
          )}

          {filtered.length === 0 && !canAddCustom && (
            <p className="px-3.5 py-3 text-xs text-[#6B6560]">{t.labels.noResult}</p>
          )}
        </div>
      )}

      {/* Selected Chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((a) => (
            <span
              key={a}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[#FCECE9] text-[#B84A39] border border-[#E8BEB6]"
            >
              <ShieldAlert className="w-3 h-3" />
              <span className="capitalize">{a}</span>
              <button
                type="button"
                onClick={() => onChange(selected.filter((x) => x !== a))}
                aria-label={`Remove ${a}`}
                className="ml-0.5 hover:text-[#2C2A29]"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
