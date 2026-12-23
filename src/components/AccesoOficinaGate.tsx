import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

interface AccesoOficinaGateProps {
  onDesbloquear: () => void;
  onVolverAObra: () => void;
}

const PIN_OFICINA_ESPERADO = (
  import.meta.env.VITE_OFICINA_PIN || '2026'
).trim();

export function AccesoOficinaGate({
  onDesbloquear,
  onVolverAObra,
}: AccesoOficinaGateProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pin.trim() === PIN_OFICINA_ESPERADO) {
      setError(null);
      onDesbloquear();
      return;
    }
    setError('PIN incorrecto. Consultá con oficina técnica.');
    setPin('');
  }

  return (
    <div className="min-h-dvh bg-[#0F172A] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-6 bg-slate-900 text-white text-center border-b border-slate-800">
          <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center mx-auto shadow-md mb-3">
            <Lock className="w-6 h-6 stroke-[2.3]" />
          </div>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#F59E0B]">
            PILOTAR · Acceso Restringido
          </p>
          <h1 className="text-xl font-extrabold tracking-tight mt-1">
            Oficina Técnica
          </h1>
          <p className="text-xs text-slate-300 mt-1.5">
            Ingresá el PIN de oficina para gestionar obras, subir planos y ver partes en tiempo real.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 bg-[#F8FAFC]">
          <div>
            <label
              htmlFor="input-pin-oficina"
              className="block text-xs font-extrabold uppercase tracking-wide text-slate-700 mb-1.5"
            >
              PIN de acceso
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="input-pin-oficina"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Ingresá el PIN (4 dígitos)"
                className="w-full font-mono-tech text-lg font-extrabold tracking-[0.3em] text-center bg-white text-[#0F172A] pl-10 pr-4 py-3 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
              />
            </div>
          </div>

          {error ? (
            <p
              id="error-pin-oficina"
              className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-center"
            >
              {error}
            </p>
          ) : null}

          <button
            id="btn-ingresar-oficina"
            type="submit"
            className="w-full h-12 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] font-extrabold text-sm shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
            <span>Ingresar a Oficina</span>
          </button>

          <button
            type="button"
            onClick={onVolverAObra}
            className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-[#0F172A] hover:bg-slate-200/70 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ir a Vista Obra (Operarios)</span>
          </button>
        </form>
      </div>
    </div>
  );
}
