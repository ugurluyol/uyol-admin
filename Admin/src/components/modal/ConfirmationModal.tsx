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
      {/* Backdrop */}
      <div
        onClick={onCancel}
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
        <div className="flex items-start space-x-4">
          <div className="flex-shrink-0 bg-red-100 dark:bg-red-950/40 p-2.5 rounded-full text-red-600 dark:text-red-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="flex-1 space-y-2">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {message}
            </p>
          </div>
        </div>

        {/* Buttons footer */}
        <div className="flex items-center justify-end space-x-3 mt-6">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isConfirming}
          >
            Ləğv et
          </Button>
          <Button
            variant="danger"
            onClick={onConfirm}
            isLoading={isConfirming}
          >
            Təsdiqlə
          </Button>
        </div>
      </div>
    </div>
  );
};
