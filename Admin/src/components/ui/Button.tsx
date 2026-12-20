import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

/**
 * U YOL Brand Book Button:
 * - Primary CTA: ONLY Lime (#DDF32C) with dark (#1E1E1E) text (NEVER white text on lime).
 * - Corner radius: 10px (rounded-[10px]).
 */
const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyle =
    'inline-flex items-center justify-center font-semibold rounded-[10px] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DDF32C] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1E1E1E] active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none';

  const variants = {
    primary:
      'bg-[#DDF32C] hover:bg-[#CEE420] text-[#1E1E1E] border border-[#DDF32C] hover:border-[#CEE420]',
    secondary:
      'bg-[#E6E6E6] hover:bg-[#DADADA] dark:bg-[#333333] dark:hover:bg-[#3F3F3F] text-[#333333] dark:text-[#F2F2F2]',
    outline:
      'border border-[#E6E6E6] dark:border-[#3A3A3A] bg-[#FCFCFC] dark:bg-[#262626] hover:bg-[#F2F2F2] dark:hover:bg-[#333333] text-[#333333] dark:text-[#F2F2F2]',
    dark:
      'bg-[#333333] hover:bg-[#1E1E1E] dark:bg-[#F2F2F2] dark:hover:bg-white text-[#F2F2F2] dark:text-[#1E1E1E]',
    danger:
      'bg-red-600 hover:bg-red-700 text-white',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-5 py-3 text-sm',
  };

  const isDisabled = disabled || isLoading;

  return (
    <button
      className={`${baseStyle} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={isDisabled}
      {...props}
    >
      {isLoading && (
        <svg
          className="animate-spin -ml-1 mr-2 h-4 w-4 text-current"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
      )}
      {children}
    </button>
  );
};

export default Button;
