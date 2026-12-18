import {
  Building2,
  ChevronDown,
  HardHat,
  LayoutDashboard,
  Radio,
} from 'lucide-react';
import type { ModoVista, Obra } from '../types/database';

interface HeaderProps {
  obras: Obra[];
  obraActiva: Obra;
  onCambiarObra: (obraId: string) => void;
  modoVista: ModoVista;
  onCambiarVista: (vista: ModoVista) => void;
  terminados: number;
  totalPilotes: number;
  observados: number;
}

export function Header({
  obras,
  obraActiva,
  onCambiarObra,
  modoVista,
  onCambiarVista,
  terminados,
  totalPilotes,
  observados,
}: HeaderProps) {
  const porcentaje =
    totalPilotes > 0 ? Math.round((terminados / totalPilotes) * 100) : 0;

  return (
    <header className="sticky top-0 z-30 bg-[#0F172A] text-white shadow-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2.5 sm:py-3">
        {/* Fila superior: Marca + Selector de Obra + Switch de Vista */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            {/* Identidad compacta */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-[#F59E0B] text-[#0F172A] flex items-center justify-center shadow-sm">
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="7" />
                  <circle cx="12" cy="12" r="2.2" fill="currentColor" />
                  <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>
              </div>
              <div className="leading-tight">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                  PILOTAR
                </h1>
                <p className="text-[11px] font-medium text-slate-400 hidden sm:block">
                  Control de Pilotes en Obra
                </p>
              </div>
            </div>

            {/* Indicador compacto de conexión en móvil */}
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-full lg:hidden">
              <Radio className="w-3 h-3 text-emerald-400" />
              <span>En vivo</span>
            </div>
          </div>

          {/* Selector de Obra + Switch Vista */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 flex-1 lg:max-w-3xl lg:justify-end">
            {/* Selector desplegable de obra */}
            <div className="relative flex-1 sm:max-w-md">
              <label htmlFor="selector-obra" className="sr-only">
                Seleccionar obra activa
              </label>
              <Building2
                className="w-4 h-4 text-[#F59E0B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="selector-obra"
                value={obraActiva.id}
                onChange={(e) => onCambiarObra(e.target.value)}
                className="w-full appearance-none bg-slate-800 hover:bg-slate-700/90 text-white font-semibold text-sm pl-9 pr-9 py-2.5 rounded-lg border border-slate-600 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:border-[#F59E0B] transition-colors cursor-pointer truncate"
              >
                {obras.map((obra) => (
                  <option
                    key={obra.id}
                    value={obra.id}
                    className="bg-slate-900 text-white"
                  >
                    {obra.nombre}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-4 h-4 text-slate-300 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
            </div>

            {/* Switch Vista Obra / Vista Oficina */}
            <div
              role="tablist"
              aria-label="Modo de visualización"
              className="grid grid-cols-2 bg-slate-800 p-1 rounded-lg border border-slate-700 shrink-0"
            >
              <button
                id="tab-vista-obra"
                type="button"
                role="tab"
                aria-selected={modoVista === 'obra'}
                onClick={() => onCambiarVista('obra')}
                className={`flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  modoVista === 'obra'
                    ? 'bg-[#F59E0B] text-[#0F172A] shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <HardHat className="w-4 h-4 shrink-0" />
                <span>Vista Obra</span>
              </button>
              <button
                id="tab-vista-oficina"
                type="button"
                role="tab"
                aria-selected={modoVista === 'oficina'}
                onClick={() => onCambiarVista('oficina')}
                className={`flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  modoVista === 'oficina'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>Vista Oficina</span>
              </button>
            </div>
          </div>
        </div>

        {/* Barra de progreso compacta */}
        <div className="mt-2.5 pt-2.5 border-t border-slate-800/90 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100 shrink-0">
            <span className="font-mono-tech text-[#F59E0B] font-bold">
              {terminados} / {totalPilotes}
            </span>
            <span>pilotes terminados</span>
            <span className="font-mono-tech text-xs bg-slate-800 text-slate-200 px-1.5 py-0.5 rounded border border-slate-700">
              {porcentaje}%
            </span>
          </div>

          <div className="flex-1 min-w-[140px] h-2.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/80">
            <div
              className="h-full bg-gradient-to-r from-[#F59E0B] to-emerald-400 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${porcentaje}%` }}
            />
          </div>

          <div className="hidden lg:flex items-center gap-3 text-xs text-slate-300 shrink-0">
            {observados > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-red-300 bg-red-950/60 border border-red-800/80 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                {observados} observado{observados === 1 ? '' : 's'}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              Sincronizado · {obraActiva.codigo_obra}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
