import { CheckCircle2, HardHat, Lock, UserCheck } from 'lucide-react';
import { OPERARIOS_OBRA } from '../data/mockData';
import type { OperarioNombre } from '../types/database';

interface SelectorOperarioModalProps {
  abierto: boolean;
  operarioActual: OperarioNombre | null;
  puedeCerrar: boolean;
  onSeleccionar: (operario: OperarioNombre) => void;
  onCerrar?: () => void;
  onIrAOficina?: () => void;
}

const INICIALES_COLOR: Record<OperarioNombre, string> = {
  Mateo: 'bg-amber-500 text-[#0F172A]',
  Agustín: 'bg-emerald-600 text-white',
  Franco: 'bg-sky-600 text-white',
  Maxi: 'bg-[#0F172A] text-[#F59E0B]',
};

export function SelectorOperarioModal({
  abierto,
  operarioActual,
  puedeCerrar,
  onSeleccionar,
  onCerrar,
  onIrAOficina,
}: SelectorOperarioModalProps) {
  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/85 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-selector-operario"
      onClick={() => {
        if (puedeCerrar && onCerrar) onCerrar();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Cabecera industrial */}
        <div className="bg-[#0F172A] text-white px-6 py-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center mx-auto shadow-md mb-3">
            <HardHat className="w-6 h-6 stroke-[2.3]" />
          </div>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#F59E0B]">
            PILOTAR · Acceso Obra
          </p>
          <h2
            id="titulo-selector-operario"
            className="text-xl font-extrabold tracking-tight mt-1"
          >
            ¿Quién está trabajando en obra?
          </h2>
          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
            Elegí tu nombre antes de cargar avances en los pozos del plano.
          </p>
        </div>

        {/* Grilla táctil de los 4 operarios */}
        <div className="p-5 sm:p-6 bg-[#F8FAFC] space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {OPERARIOS_OBRA.map((nombre) => {
              const seleccionado = operarioActual === nombre;
              return (
                <button
                  key={nombre}
                  id={`btn-elegir-operario-${nombre
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')}`}
                  type="button"
                  onClick={() => onSeleccionar(nombre)}
                  className={`relative flex flex-col items-center justify-center gap-2.5 p-4 rounded-2xl border-2 transition-all active:scale-[0.98] cursor-pointer shadow-xs ${
                    seleccionado
                      ? 'bg-amber-50 border-[#F59E0B] ring-2 ring-[#F59E0B]/30'
                      : 'bg-white border-slate-200 hover:border-[#0F172A] hover:bg-slate-50'
                  }`}
                >
                  {seleccionado ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 absolute top-2.5 right-2.5" />
                  ) : null}
                  <span
                    className={`w-12 h-12 rounded-full font-extrabold text-lg flex items-center justify-center shadow-xs ${INICIALES_COLOR[nombre]}`}
                  >
                    {nombre.charAt(0)}
                  </span>
                  <span className="text-base font-extrabold text-[#0F172A]">
                    {nombre}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
              Podés cambiar de operario en cualquier momento
            </span>
            {puedeCerrar && onCerrar ? (
              <button
                type="button"
                onClick={onCerrar}
                className="text-xs font-bold text-slate-600 hover:text-[#0F172A] cursor-pointer"
              >
                Cancelar
              </button>
            ) : null}
          </div>

          {onIrAOficina ? (
            <div className="pt-3 border-t border-slate-200 flex justify-center">
              <button
                id="btn-acceso-oficina-modal"
                type="button"
                onClick={onIrAOficina}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-[#0F172A] hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Soy de Oficina Técnica (ingresar con PIN)</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
