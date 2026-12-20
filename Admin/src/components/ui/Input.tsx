import React, { forwardRef } from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, className = '', type = 'text', id, ...props }, ref) => {
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={id}
            className="block text-xs font-medium text-[#3A3A3A] dark:text-[#B5B5B5]"
          >
            {label}
          </label>
        )}
        <input
          id={id}
          type={type}
          ref={ref}
          className={`w-full px-3.5 py-2.5 bg-[#F2F2F2] dark:bg-[#1E1E1E] border ${
            error
              ? 'border-red-500 focus:ring-red-500/20 focus:border-red-500'
              : 'border-[#E6E6E6] dark:border-[#3A3A3A] focus:bg-[#FCFCFC] dark:focus:bg-[#262626] focus:border-[#333333] dark:focus:border-[#DDF32C] focus:ring-[#DDF32C]/25'
          } rounded-[10px] text-sm text-[#333333] dark:text-[#F2F2F2] placeholder-[#8C8C8C] focus:outline-none focus:ring-4 transition-all duration-150 ${className}`}
          {...props}
        />
        {error && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

export default Input;
