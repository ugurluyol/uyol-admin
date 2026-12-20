import React from 'react';
import { AlertTriangle } from 'lucide-react';
import Button from '../ui/Button';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  isConfirming?: boolean;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  isConfirming = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onCancel}
        className="absolute inset-0 bg-[#1E1E1E]/60 backdrop-blur-xs"
      />

      <div className="relative w-full max-w-md bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] rounded-2xl shadow-xl p-6 overflow-hidden">
        <div className="flex items-start space-x-4">
          <div className="flex-shrink-0 bg-red-100 dark:bg-red-950/40 p-2.5 rounded-[10px] text-red-600 dark:text-red-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="flex-1 space-y-1.5">
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
              {title}
            </h3>
            <p className="text-sm text-[#666666] dark:text-[#B5B5B5]">
              {message}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end space-x-2.5 mt-6">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isConfirming}
          >
            Ləğv edin
          </Button>
          <Button
            variant="danger"
            onClick={onConfirm}
            isLoading={isConfirming}
          >
            Təsdiqləyin
          </Button>
        </div>
      </div>
    </div>
  );
};
