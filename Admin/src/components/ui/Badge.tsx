import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'success' | 'warning' | 'info' | 'danger' | 'slate' | 'brand';
  className?: string;
}

const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'slate',
  className = '',
}) => {
  const baseStyle =
    'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium tracking-wide transition-all';

  const variants = {
    brand: 'bg-[#DDF32C] text-[#1E1E1E] font-semibold',
    success: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
    warning: 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    danger: 'bg-red-500/12 text-red-700 dark:bg-red-500/15 dark:text-red-400',
    info: 'bg-[#333333]/10 text-[#333333] dark:bg-[#DDF32C]/15 dark:text-[#DDF32C]',
    slate: 'bg-[#E6E6E6] text-[#3A3A3A] dark:bg-[#333333] dark:text-[#D4D4D4]',
  };

  return (
    <span className={`${baseStyle} ${variants[variant]} ${className}`}>
      {children}
    </span>
  );
};

export default Badge;
