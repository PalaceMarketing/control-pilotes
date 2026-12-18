import { MapPin, X } from 'lucide-react';
import { useState } from 'react';
import type { NuevoPiloteInput } from '../types/database';

interface NuevoPinModalProps {
  coordenada: { posX: number; posY: number } | null;
  sugerenciaCodigo: string;
  onCerrar: () => void;
  onCrear: (input: NuevoPiloteInput) => Promise<void>;
}

export function NuevoPinModal({
  coordenada,
  sugerenciaCodigo,
  onCerrar,
  onCrear,
}: NuevoPinModalProps) {
  const [codigo, setCodigo] = useState(sugerenciaCodigo);
  const [diametro, setDiametro] = useState('0.50');
  const [profundidad, setProfundidad] = useState('9.00');
  const [tieneCampana, setTieneCampana] = useState(false);
  const [diamCampana, setDiamCampana] = useState('1.00');
  const [creando, setCreando] = useState(false);

  if (!coordenada) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!coordenada || !codigo.trim()) return;
    setCreando(true);
    try {
      const code = codigo.trim().toUpperCase();
      await onCrear({
        codigo: code,
        eje_x: code.charAt(0) || 'M',
        eje_y: code.slice(1) || '1',
        pos_x: coordenada.posX,
        pos_y: coordenada.posY,
        diametro_proyecto_m: Number.parseFloat(diametro) || 0.5,
        tiene_campana: tieneCampana,
        diametro_campana_proyecto_m: tieneCampana
          ? Number.parseFloat(diamCampana) || 1.0
          : null,
        profundidad_teorica_m: Number.parseFloat(profundidad) || 9.0,
      });
      onCerrar();
    } finally {
      setCreando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-nuevo-pin"
      onClick={onCerrar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-4 py-3.5 bg-[#0F172A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F59E0B]" />
            <h3 id="titulo-nuevo-pin" className="text-sm font-extrabold">
              Nuevo pilote manual en plano
            </h3>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          <p className="text-xs text-slate-600 font-mono-tech bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
            Coordenadas calibradas: X {coordenada.posX.toFixed(1)}% · Y{' '}
            {coordenada.posY.toFixed(1)}%
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Código del pilote
              </label>
              <input
                type="text"
                required
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                className="w-full font-mono-tech font-bold text-sm px-3 py-2 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Diámetro proy. (m)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.2"
                required
                value={diametro}
                onChange={(e) => setDiametro(e.target.value)}
                className="w-full font-mono-tech font-bold text-sm px-3 py-2 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Prof. teórica (m)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                required
                value={profundidad}
                onChange={(e) => setProfundidad(e.target.value)}
                className="w-full font-mono-tech font-bold text-sm px-3 py-2 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ¿Lleva campana?
              </label>
              <select
                value={tieneCampana ? 'si' : 'no'}
                onChange={(e) => setTieneCampana(e.target.value === 'si')}
                className="w-full text-sm font-bold px-3 py-2 rounded-xl border-2 border-slate-300 bg-white focus:border-[#0F172A] focus:outline-none"
              >
                <option value="no">Sin campana</option>
                <option value="si">Con campana</option>
              </select>
            </div>
          </div>

          {tieneCampana ? (
            <div>
              <label className="block text-xs font-bold text-amber-900 mb-1">
                Diámetro de campana de proyecto (m)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.5"
                required
                value={diamCampana}
                onChange={(e) => setDiamCampana(e.target.value)}
                className="w-full font-mono-tech font-bold text-sm px-3 py-2 rounded-xl border-2 border-amber-400 bg-amber-50/40 focus:border-[#0F172A] focus:outline-none"
              />
            </div>
          ) : null}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCerrar}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creando}
              className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-xs font-extrabold cursor-pointer"
            >
              {creando ? 'Agregando...' : 'Agregar al plano'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
