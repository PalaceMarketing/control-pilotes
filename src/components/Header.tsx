import {
  Building2,
  ChevronDown,
  HardHat,
  LayoutDashboard,
  Link2,
  LogOut,
  Radio,
  RefreshCw,
  User,
} from 'lucide-react';
import type { ModoVista, Obra, OperarioNombre } from '../types/database';

interface HeaderProps {
  esPortalOficina: boolean;
  obras: Obra[];
  obraActiva: Obra | null;
  onCambiarObra: (obraId: string) => void;
  modoVista: ModoVista;
  onCambiarVista?: (vista: ModoVista) => void;
  terminados: number;
  totalPilotes: number;
  observados: number;
  operarioActivo?: OperarioNombre | null;
  onCambiarOperario?: () => void;
  enNube: boolean;
  sincronizando: boolean;
  onRefrescarManual: () => void;
  onCopiarLinkObra?: () => void;
  onSalirOficina?: () => void;
}

export function Header({
  esPortalOficina,
  obras,
  obraActiva,
  onCambiarObra,
  modoVista,
  onCambiarVista,
  terminados,
  totalPilotes,
  observados,
  operarioActivo,
  onCambiarOperario,
  enNube,
  sincronizando,
  onRefrescarManual,
  onCopiarLinkObra,
  onSalirOficina,
}: HeaderProps) {
  const porcentaje =
    totalPilotes > 0 ? Math.round((terminados / totalPilotes) * 100) : 0;

  const obrasActivas = obras.filter((o) => o.activa);
  const obrasArchivadas = obras.filter((o) => !o.activa);

  return (
    <header className="sticky top-0 z-30 bg-[#0F172A] text-white shadow-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2.5 sm:py-3">
        {/* Fila superior: Marca + Selector de Obra + Controles según rol */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-2">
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
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                    PILOTAR
                  </h1>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                      esPortalOficina
                        ? 'bg-white text-[#0F172A]'
                        : 'bg-[#F59E0B] text-[#0F172A]'
                    }`}
                  >
                    {esPortalOficina ? 'Oficina' : 'Obra'}
                  </span>
                </div>
                <p className="text-[11px] font-medium text-slate-400 hidden sm:block">
                  {esPortalOficina
                    ? 'Panel de Oficina Técnica'
                    : 'Control de Pilotes en Obra'}
                </p>
              </div>
            </div>

            {/* Indicador compacto de sincronización en móvil */}
            <button
              type="button"
              onClick={onRefrescarManual}
              title="Actualizar datos desde el servidor"
              className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border cursor-pointer lg:hidden ${
                enNube
                  ? 'text-emerald-300 bg-slate-800/90 border-slate-700'
                  : 'text-amber-300 bg-slate-800/90 border-amber-700/60'
              }`}
            >
              <RefreshCw
                className={`w-3 h-3 ${sincronizando ? 'animate-spin' : ''}`}
              />
              <span>{enNube ? 'En vivo' : 'Local'}</span>
            </button>
          </div>

          {/* Selector de Obra + Controles específicos de Obra o de Oficina */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 flex-1 lg:max-w-4xl lg:justify-end">
            {/* Selector desplegable de obra */}
            {obraActiva ? (
              <div className="relative flex-1 sm:max-w-md">
                <label htmlFor="selector-obra" className="sr-only">
                  Seleccionar obra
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
                  {esPortalOficina && obrasArchivadas.length > 0 ? (
                    <>
                      <optgroup label="Obras activas" className="bg-slate-900">
                        {obrasActivas.map((obra) => (
                          <option
                            key={obra.id}
                            value={obra.id}
                            className="bg-slate-900 text-white"
                          >
                            {obra.nombre}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Archivadas" className="bg-slate-900">
                        {obrasArchivadas.map((obra) => (
                          <option
                            key={obra.id}
                            value={obra.id}
                            className="bg-slate-900 text-slate-300"
                          >
                            [Archivada] {obra.nombre}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    obras.map((obra) => (
                      <option
                        key={obra.id}
                        value={obra.id}
                        className="bg-slate-900 text-white"
                      >
                        {obra.nombre}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown
                  className="w-4 h-4 text-slate-300 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
            ) : null}

            {/* MODO OBRA: Chip de operario activo (SIN acceso a Vista Oficina) */}
            {!esPortalOficina && onCambiarOperario ? (
              <button
                id="btn-operario-activo"
                type="button"
                onClick={onCambiarOperario}
                className="flex items-center justify-between sm:justify-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-bold text-white cursor-pointer transition-colors shrink-0"
              >
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-4 h-4 text-[#F59E0B]" />
                  <span>
                    Operario:{' '}
                    <strong className="text-[#F59E0B]">
                      {operarioActivo ?? 'Elegir'}
                    </strong>
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-slate-300 bg-slate-900/80 px-2 py-0.5 rounded border border-slate-700">
                  Cambiar
                </span>
              </button>
            ) : null}

            {/* MODO OFICINA: Switch Panel Oficina / Plano (Calibrar) + Link obra + Salir */}
            {esPortalOficina && onCambiarVista ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  role="tablist"
                  aria-label="Modo de visualización oficina"
                  className="grid grid-cols-2 bg-slate-800 p-1 rounded-lg border border-slate-700 flex-1 sm:flex-initial"
                >
                  <button
                    id="tab-vista-oficina"
                    type="button"
                    role="tab"
                    aria-selected={modoVista === 'oficina'}
                    onClick={() => onCambiarVista('oficina')}
                    className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      modoVista === 'oficina'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <LayoutDashboard className="w-4 h-4 shrink-0" />
                    <span>Panel Oficina</span>
                  </button>
                  <button
                    id="tab-vista-obra"
                    type="button"
                    role="tab"
                    aria-selected={modoVista === 'obra'}
                    onClick={() => onCambiarVista('obra')}
                    className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      modoVista === 'obra'
                        ? 'bg-[#F59E0B] text-[#0F172A] shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <HardHat className="w-4 h-4 shrink-0" />
                    <span>Plano</span>
                  </button>
                </div>

                {onCopiarLinkObra ? (
                  <button
                    id="btn-copiar-link-obra"
                    type="button"
                    onClick={onCopiarLinkObra}
                    title="Copiar link de acceso para operarios en obra"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-amber-300 cursor-pointer transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Link obra</span>
                  </button>
                ) : null}

                {onSalirOficina ? (
                  <button
                    id="btn-salir-oficina"
                    type="button"
                    onClick={onSalirOficina}
                    title="Bloquear acceso de oficina"
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-red-950/70 border border-slate-700 hover:border-red-700 text-xs font-bold text-slate-300 hover:text-red-200 cursor-pointer transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Salir</span>
                  </button>
                ) : null}
              </div>
            ) : null}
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
            <button
              type="button"
              onClick={onRefrescarManual}
              className={`inline-flex items-center gap-1.5 font-medium hover:underline cursor-pointer ${
                enNube ? 'text-emerald-300' : 'text-amber-300'
              }`}
              title="Sincronizar ahora"
            >
              {sincronizando ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Radio className="w-3.5 h-3.5" />
              )}
              <span>
                {enNube ? 'Sincronizado en nube' : 'Modo sin conexión'}
                {obraActiva ? ` · ${obraActiva.codigo_obra}` : ''}
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
