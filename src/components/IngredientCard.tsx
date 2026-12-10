import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { PantryItem } from '../types';

interface IngredientCardProps {
  item: PantryItem;
  canEdit: boolean;
  onEdit: (item: PantryItem) => void;
  onDelete: (item: PantryItem) => void;
}

export const IngredientCard: React.FC<IngredientCardProps> = ({
  item,
  canEdit,
  onEdit,
  onDelete,
}) => {
  return (
    <div className="bg-white rounded-xl border border-[#E5DDD0] px-4 py-3 flex items-center justify-between gap-3">
      <div>
        <p className="font-semibold text-[#2C2A29] text-sm">{item.name}</p>
        <p className="text-xs text-[#6B6560] mt-0.5">
          Available:{' '}
          <span className="font-semibold text-[#2C2A29]">
            {item.quantity} {item.unit}
          </span>
        </p>
      </div>
      {canEdit && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(item)}
            aria-label={`Edit ${item.name}`}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#6B6560] hover:bg-[#F3EDE2] hover:text-[#2C2A29] transition-colors"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(item)}
            aria-label={`Delete ${item.name}`}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#B84A39] hover:bg-[#FCECE9] transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
