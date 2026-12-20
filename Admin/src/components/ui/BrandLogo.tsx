import React from 'react';

interface BrandLogoProps {
  /**
   * Brand Book 01 · Söz nişanı:
   * - dark:  «U» lime (#DDF32C), «YOL» white (#FFFFFF) — ONLY on dark background (#1E1E1E / #333333)
   * - light: Full dark (#1E1E1E) — on light background (#FCFCFC / #F2F2F7). Lime is NEVER text on light bg.
   * - lime:  Full dark (#1E1E1E) — on lime background (#DDF32C)
   * - auto:  Full dark in light mode; lime «U» + white «YOL» in dark mode
   */
  variant?: 'dark' | 'light' | 'lime' | 'auto';
  size?: 'sm' | 'md' | 'lg';
  showBadge?: boolean;
  subtitle?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'auto',
  size = 'md',
  showBadge = true,
  subtitle,
  className = '',
}) => {
  const sizeClasses = {
    sm: { word: 'text-lg leading-none', badge: 'h-7 w-7 text-sm rounded-[8px]' },
    md: { word: 'text-xl leading-none', badge: 'h-9 w-9 text-base rounded-[8px]' },
    lg: { word: 'text-3xl leading-none', badge: 'h-12 w-12 text-xl rounded-[10px]' },
  }[size];

  const uColor =
    variant === 'dark'
      ? 'text-[#DDF32C]'
      : variant === 'auto'
      ? 'text-[#1E1E1E] dark:text-[#DDF32C]'
      : 'text-[#1E1E1E]';

  const yolColor =
    variant === 'dark'
      ? 'text-white'
      : variant === 'auto'
      ? 'text-[#1E1E1E] dark:text-white'
      : 'text-[#1E1E1E]';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {showBadge && (
        <span
          aria-hidden="true"
          className={`inline-flex items-center justify-center bg-[#1E1E1E] text-[#DDF32C] font-semibold tracking-tight shrink-0 ${sizeClasses.badge}`}
        >
          U
        </span>
      )}
      <div className="flex flex-col">
        <span className={`font-semibold tracking-tight ${sizeClasses.word}`}>
          <span className={uColor}>U</span>{' '}
          <span className={yolColor}>YOL</span>
        </span>
        {subtitle && (
          <span
            className={`text-[10px] font-medium tracking-wide mt-0.5 ${
              variant === 'dark'
                ? 'text-[#B5B5B5]'
                : variant === 'auto'
                ? 'text-[#666666] dark:text-[#B5B5B5]'
                : 'text-[#3A3A3A]'
            }`}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};

export default BrandLogo;
