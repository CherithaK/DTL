import React, { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface MealImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export const MealImage: React.FC<MealImageProps> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`bg-[#F3EDE2] text-[#C86D51] flex flex-col items-center justify-center gap-1.5 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-8 h-8 opacity-80" />
        <span className="text-xs font-medium text-[#6B6560] px-2 text-center line-clamp-1">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={`object-cover bg-[#F3EDE2] ${className}`}
      loading="lazy"
    />
  );
};
