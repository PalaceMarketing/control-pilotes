import {
  AlertTriangle,
  Archive,
  Building2,
  Camera,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FolderPlus,
  Layers,
  MessageSquareText,
  ScanLine,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  EstadoPilote,
  Obra,
  PiloteConRegistro,
  Plano,
} from '../types/database';
import { exportarParteDiarioCsv } from '../utils/csvExport';
import {
  ESTADO_CONFIG,
  ESTADOS_ORDEN,
  formatDiametroCm,
  formatEtiquetaProfundidad,
  formatFechaHoraAR,
  formatM3,
  formatMetros,
  resolverCampanaRealizada,
} from '../utils/formatters';

interface OfficeDashboardProps {
  obra: Obra;
  plano: Plano | null;
  pilotes: PiloteConRegistro[];
  cantidadArchivadas: number;
  onAbrirDetallePilote: (pilote: PiloteConRegistro) => void;
  onAbrirModalPlano: () => void;
  onAbrirNuevaObra: () => void;
  onAbrirGestionObras: () => void;
  onExportadoCsv: (nombreArchivo: string, cantidad: number) => void;
}

export function OfficeDashboard({
  obra,
  plano,
  pilotes,
  cantidadArchivadas,
  onAbrirDetallePilote,
  onAbrirModalPlano,
  onAbrirNuevaObra,
  onAbrirGestionObras,
  onExportadoCsv,
}: OfficeDashboardProps) {
  const [filtroEstado, setFiltroEstado] = useState<EstadoPilote | 'todos'>('todos');
  const [busqueda, setBusqueda] = useState('');

  // Métricas KPI calculadas en una sola pasada
  const kpis = useMemo(() => {
    let terminados = 0;
    let enProceso = 0;
    let observados = 0;
    let pendientes = 0;
    let hormigonTotal = 0;

    for (const p of pilotes) {
      const est = p.registro.estado;
      if (est === 'terminado') terminados += 1;
      else if (est === 'en_proceso') enProceso += 1;
      else if (est === 'observado') observados += 1;
      else pendientes += 1;

      if (p.registro.hormigon_m3 !== null) {
        hormigonTotal += p.registro.hormigon_m3;
      }
    }

    return {
      total: pilotes.length,
      terminados,
      enProceso,
      observados,
      pendientes,
      hormigonTotal: Number(hormigonTotal.toFixed(2)),
      pctTerminados:
        pilotes.length > 0 ? Math.round((terminados / pilotes.length) * 100) : 0,
    };
  }, [pilotes]);

  const pilotesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pilotes.filter((p) => {
      if (filtroEstado !== 'todos' && p.registro.estado !== filtroEstado) {
        return false;
      }
      if (!q) return true;
      return (
        p.codigo.toLowerCase().includes(q) ||
        p.registro.operario.toLowerCase().includes(q) ||
        p.registro.observaciones.toLowerCase().includes(q)
      );
    });
  }, [pilotes, filtroEstado, busqueda]);

  function handleExportarCsv() {
    const nombreArchivo = exportarParteDiarioCsv(obra, pilotesFiltrados);
    onExportadoCsv(nombreArchivo, pilotesFiltrados.length);
  }

  return (
    <section
      aria-label="Panel de monitoreo en tiempo real — Vista Oficina"
      className="space-y-4 sm:space-y-5"
    >
      {/* Encabezado contextual de obra + acciones de oficina */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech text-xs font-bold bg-slate-100 text-[#0F172A] px-2 py-0.5 rounded border border-slate-300">
              {obra.codigo_obra}
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
              {obra.nombre}
            </h2>
            {!obra.activa ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                <Archive className="w-3 h-3" />
                Obra archivada
              </span>
            ) : null}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            {obra.ubicacion} · Plano activo:{' '}
            <span className="font-semibold text-slate-800">
              {plano ? plano.nombre : 'Sin plano cargado todavía'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-nueva-obra"
            type="button"
            onClick={onAbrirNuevaObra}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-[#F59E0B]" />
            <span>Nueva obra</span>
          </button>

          <button
            id="btn-gestionar-obras"
            type="button"
            onClick={onAbrirGestionObras}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Building2 className="w-4 h-4 text-slate-600" />
            <span>
              Gestionar obras
              {cantidadArchivadas > 0 ? ` (${cantidadArchivadas} arch.)` : ''}
            </span>
          </button>

          <button
            id="btn-subir-nuevo-plano"
            type="button"
            onClick={onAbrirModalPlano}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
          >
            <ScanLine className="w-4 h-4 text-[#F59E0B]" />
            <span>{plano ? 'Subir nuevo plano' : 'Subir primer plano'}</span>
          </button>

          <button
            id="btn-exportar-csv"
            type="button"
            onClick={handleExportarCsv}
            disabled={pilotesFiltrados.length === 0}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0F172A] text-xs sm:text-sm font-extrabold shadow-xs transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 stroke-[2.5]" />
            <span>Exportar Parte Diario (CSV)</span>
          </button>
        </div>
      </div>

      {/* Aviso destacado cuando una obra nueva todavía no tiene plano cargado */}
      {!plano ? (
        <div className="bg-amber-50/90 border-2 border-dashed border-amber-400 rounded-2xl p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center mx-auto shadow-xs">
            <Upload className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#0F172A]">
              Esta obra está lista para recibir su plano
            </h3>
            <p className="text-xs sm:text-sm text-amber-950/80 max-w-lg mx-auto mt-1">
              Subí el PDF o imagen del plano de replanteo para que la IA detecte los pozos.
              Apenas lo apliques, los operarios lo verán automáticamente en sus celulares.
            </p>
          </div>
          <button
            type="button"
            onClick={onAbrirModalPlano}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-extrabold shadow-sm cursor-pointer transition-colors"
          >
            <ScanLine className="w-4 h-4 text-[#F59E0B]" />
            <span>Subir y escanear plano ahora</span>
          </button>
        </div>
      ) : null}

      {/* Tarjetas KPI (5 métricas principales) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Total */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wide">
              Total Pilotes
            </span>
            <Layers className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono-tech text-2xl sm:text-3xl font-extrabold text-[#0F172A] mt-2">
            {kpis.total}
          </p>
          <p className="text-[11px] font-medium text-slate-500 mt-1">
            {kpis.pendientes} pendiente{kpis.pendientes === 1 ? '' : 's'}
          </p>
        </div>

        {/* Terminados */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-xs font-bold uppercase tracking-wide">
              Terminados
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="font-mono-tech text-2xl sm:text-3xl font-extrabold text-emerald-700">
              {kpis.terminados}
            </p>
            <span className="font-mono-tech text-xs font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
              {kpis.pctTerminados}%
            </span>
          </div>
          <p className="text-[11px] font-medium text-slate-500 mt-1">
            Hormigonados y aprobados
          </p>
        </div>

        {/* En proceso */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-amber-800">
            <span className="text-xs font-bold uppercase tracking-wide">
              En proceso
            </span>
            <Clock3 className="w-4 h-4 text-amber-500" />
          </div>
          <p className="font-mono-tech text-2xl sm:text-3xl font-extrabold text-amber-700 mt-2">
            {kpis.enProceso}
          </p>
          <p className="text-[11px] font-medium text-slate-500 mt-1">
            Perforación / armadura activa
          </p>
        </div>

        {/* Observados */}
        <div
          className={`rounded-xl border p-3.5 sm:p-4 shadow-xs ${
            kpis.observados > 0
              ? 'bg-red-50/70 border-red-300'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-red-700">
            <span className="text-xs font-bold uppercase tracking-wide">
              Observados
            </span>
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <p className="font-mono-tech text-2xl sm:text-3xl font-extrabold text-red-700 mt-2">
            {kpis.observados}
          </p>
          <p className="text-[11px] font-semibold text-red-800/80 mt-1">
            {kpis.observados > 0
              ? 'Requiere revisión técnica'
              : 'Sin incidencias abiertas'}
          </p>
        </div>

        {/* Hormigón acumulado */}
        <div className="col-span-2 sm:col-span-1 bg-[#0F172A] text-white rounded-xl border border-slate-800 p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-amber-400">
            <span className="text-xs font-bold uppercase tracking-wide">
              Hormigón Acum.
            </span>
            <Sparkles className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <p className="font-mono-tech text-2xl sm:text-3xl font-extrabold text-white mt-2">
            {kpis.hormigonTotal.toFixed(2)}
            <span className="text-sm font-bold text-[#F59E0B] ml-1">m³</span>
          </p>
          <p className="text-[11px] font-medium text-slate-400 mt-1">
            Volumen real certificado
          </p>
        </div>
      </div>

      {/* Tabla de Seguimiento en Tiempo Real */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Filtros y buscador */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Filtros rápidos por estado */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              id="filtro-tabla-todos"
              type="button"
              onClick={() => setFiltroEstado('todos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                filtroEstado === 'todos'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              Todos ({kpis.total})
            </button>
            {ESTADOS_ORDEN.map((est) => {
              const cfg = ESTADO_CONFIG[est];
              const count =
                est === 'terminado'
                  ? kpis.terminados
                  : est === 'en_proceso'
                    ? kpis.enProceso
                    : est === 'observado'
                      ? kpis.observados
                      : kpis.pendientes;
              const activo = filtroEstado === est;
              return (
                <button
                  key={est}
                  id={`filtro-tabla-${est}`}
                  type="button"
                  onClick={() => setFiltroEstado(est)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    activo
                      ? `${cfg.badgeBg} ${cfg.badgeText} ${cfg.badgeBorder}`
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${cfg.dotColor}`} />
                  <span>{cfg.label}</span>
                  <span className="font-mono-tech text-[11px] opacity-80">
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Buscador por código de pilote / operario */}
          <div className="relative w-full lg:w-72">
            <label htmlFor="buscador-pilotes" className="sr-only">
              Buscar por código de pilote
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="buscador-pilotes"
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar pilote (A1, C3) u operario"
              className="w-full text-sm font-medium bg-white text-[#0F172A] pl-9 pr-8 py-2 rounded-xl border border-slate-300 focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/40"
            />
            {busqueda ? (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Tabla responsiva con scroll horizontal limpio en móvil */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                <th className="py-3 px-4">Pilote</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-3">Diámetro Pozo</th>
                <th className="py-3 px-3">Campana</th>
                <th className="py-3 px-3">Profundidad (Teór. / Final)</th>
                <th className="py-3 px-3 text-right">Hormigón (m³)</th>
                <th className="py-3 px-3">Última actualización</th>
                <th className="py-3 px-3">Operario</th>
                <th className="py-3 px-4 text-right">Detalle / Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {pilotesFiltrados.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 px-4 text-center text-slate-500 font-medium"
                  >
                    No se encontraron pilotes con los filtros actuales.
                  </td>
                </tr>
              ) : (
                pilotesFiltrados.map((p) => {
                  const r = p.registro;
                  const cfg = ESTADO_CONFIG[r.estado];
                  const tieneNotas = Boolean(r.observaciones.trim());
                  const tieneFoto = Boolean(r.foto_url);
                  const conCampanaReal = resolverCampanaRealizada(p, r);
                  const etiquetaProf = formatEtiquetaProfundidad(
                    r.profundidad_real_m,
                    conCampanaReal
                  );

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        r.estado === 'observado' ? 'bg-red-50/35' : ''
                      }`}
                    >
                      {/* Pilote */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-8 h-8 rounded-lg font-mono-tech font-extrabold text-xs flex items-center justify-center shrink-0 ${cfg.pinBg} ${cfg.pinText}`}
                          >
                            {p.codigo}
                          </span>
                          <span className="text-xs font-semibold text-slate-500 font-mono-tech">
                            {p.eje_x}-{p.eje_y}
                          </span>
                        </div>
                      </td>

                      {/* Estado */}
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${cfg.badgeBg} ${cfg.badgeText} ${cfg.badgeBorder}`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${cfg.dotColor}`}
                          />
                          {cfg.label}
                        </span>
                      </td>

                      {/* Diámetro autocompletado del plano */}
                      <td className="py-3 px-3 font-mono-tech text-xs whitespace-nowrap">
                        <span className="font-bold text-[#0F172A]">
                          Ø {formatDiametroCm(p.diametro_proyecto_m)}
                        </span>
                        <span className="ml-1.5 text-slate-500">
                          ({formatMetros(p.diametro_proyecto_m)})
                        </span>
                      </td>

                      {/* Campana (c/c vs s/c) */}
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        {conCampanaReal ? (
                          <div className="flex flex-col">
                            <span className="font-bold text-amber-900">
                              Sí · c/c
                            </span>
                            <span className="font-mono-tech text-[11px] text-slate-600">
                              Ø{' '}
                              {formatDiametroCm(
                                p.diametro_campana_proyecto_m ??
                                  r.diametro_campana_real_m ??
                                  p.diametro_proyecto_m * 2
                              )}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-600 font-semibold">
                            No · s/c
                          </span>
                        )}
                      </td>

                      {/* Profundidad Proy / Real */}
                      <td className="py-3 px-3 font-mono-tech text-xs whitespace-nowrap">
                        <span className="text-slate-500">
                          {formatMetros(p.profundidad_teorica_m)}
                        </span>
                        <span className="mx-1 text-slate-400">/</span>
                        <span
                          className={
                            etiquetaProf
                              ? r.profundidad_real_m !== null &&
                                r.profundidad_real_m < p.profundidad_teorica_m
                                ? 'font-bold text-amber-800'
                                : 'font-bold text-[#0F172A]'
                              : 'text-slate-400'
                          }
                        >
                          {etiquetaProf ?? '—'}
                        </span>
                      </td>

                      {/* Hormigón */}
                      <td className="py-3 px-3 text-right font-mono-tech text-xs font-bold text-[#0F172A] whitespace-nowrap">
                        {formatM3(r.hormigon_m3)}
                      </td>

                      {/* Última actualización */}
                      <td className="py-3 px-3 font-mono-tech text-xs text-slate-600 whitespace-nowrap">
                        {formatFechaHoraAR(r.actualizado_en)}
                      </td>

                      {/* Operario */}
                      <td className="py-3 px-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {r.operario || (
                          <span className="text-slate-400 font-normal">
                            Sin asignar
                          </span>
                        )}
                      </td>

                      {/* Detalle / Notas */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          id={`btn-ver-detalle-${p.codigo}`}
                          type="button"
                          onClick={() => onAbrirDetallePilote(p)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            r.estado === 'observado'
                              ? 'bg-red-600 hover:bg-red-700 text-white border-red-700'
                              : 'bg-white hover:bg-slate-100 text-[#0F172A] border-slate-300'
                          }`}
                        >
                          {tieneNotas ? (
                            <MessageSquareText className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>{tieneNotas ? 'Ver notas' : 'Detalle'}</span>
                          {tieneFoto ? (
                            <Camera className="w-3 h-3 opacity-80" />
                          ) : null}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pie de tabla */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Mostrando{' '}
            <strong className="font-mono-tech text-[#0F172A]">
              {pilotesFiltrados.length}
            </strong>{' '}
            de{' '}
            <strong className="font-mono-tech text-[#0F172A]">
              {pilotes.length}
            </strong>{' '}
            pilotes de la obra
          </span>
          <span className="font-medium text-slate-500">
            Hacé clic en &ldquo;Ver notas / Detalle&rdquo; para inspeccionar fotos o editar registros
          </span>
        </div>
      </div>
    </section>
  );
}
