import { CheckCircle2, X } from 'lucide-react';

export interface ToastData {
  id: number;
  titulo: string;
  subtitulo?: string;
}

interface ToastProps {
  toast: ToastData | null;
  onCerrar: () => void;
}

export function Toast({ toast, onCerrar }: ToastProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[380px] z-[60] animate-toast-in"
    >
      <div className="bg-[#0F172A] text-white rounded-xl border-2 border-[#F59E0B] shadow-2xl px-4 py-3 flex items-start gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-extrabold leading-snug">{toast.titulo}</p>
          {toast.subtitulo ? (
            <p className="text-xs text-slate-300 mt-0.5">{toast.subtitulo}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar notificación"
          className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
