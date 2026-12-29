import { X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  isError?: boolean;
}

interface ToastProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

export function Toast({ toast, onClose }: ToastProps) {
  if (!toast) return null;
  return (
    <div
      role="status"
      className={`no-print fixed bottom-5 right-5 z-50 flex items-center gap-3 max-w-sm rounded-lg px-4 py-3 text-sm font-medium shadow-lg transition-opacity ${
        toast.isError ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white'
      }`}
    >
      <span className="leading-snug">{toast.text}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="opacity-75 hover:opacity-100 shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
