import {
  FileText,
  Hand,
  Maximize2,
  Minus,
  Plus,
  PlusCircle,
  RotateCw,
  Tag,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  EstadoPilote,
  PiloteConRegistro,
  Plano,
  RotacionPlano,
} from '../types/database';
import {
  ESTADO_CONFIG,
  ESTADOS_ORDEN,
  formatMetros,
} from '../utils/formatters';
import {
  acortarCodigoPilote,
  invertirCoordPorRotacion,
  transformarCoordPorRotacion,
} from '../utils/pdfRenderer';
import { SvgBlueprint, SvgPdfSimulado } from './SvgBlueprints';

interface BlueprintViewerProps {
  plano: Plano;
  pilotes: PiloteConRegistro[];
  piloteSeleccionadoId: string | null;
  onSeleccionarPilote: (pilote: PiloteConRegistro) => void;
  onAgregarPinEnCoordenada?: (posX: number, posY: number) => void;
  onRotarPlano?: (nuevaRotacion: RotacionPlano) => void;
}

const MIN_ZOOM = 0.85;
const MAX_ZOOM = 4.0;
const ZOOM_STEP = 0.35;

export function BlueprintViewer({
  plano,
  pilotes,
  piloteSeleccionadoId,
  onSeleccionarPilote,
  onAgregarPinEnCoordenada,
  onRotarPlano,
}: BlueprintViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [arrastrando, setArrastrando] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState<EstadoPilote | 'todos'>('todos');
  const [modoAgregarPin, setModoAgregarPin] = useState(false);
  const [mostrarEtiquetas, setMostrarEtiquetas] = useState(true);
  const [rotacionLocal, setRotacionLocal] = useState<RotacionPlano>(
    plano.rotacion_grados ?? 0
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const blueprintBoxRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  const rotacion: RotacionPlano = plano.rotacion_grados ?? rotacionLocal;
  const esRotacionImpar = rotacion === 90 || rotacion === 270;
  const aspectBase = plano.aspect_ratio > 0 ? plano.aspect_ratio : 1000 / 720;
  const aspectEfectivo = esRotacionImpar ? 1 / aspectBase : aspectBase;

  const conteos: Record<EstadoPilote, number> = {
    pendiente: 0,
    en_proceso: 0,
    terminado: 0,
    observado: 0,
  };
  for (const p of pilotes) {
    conteos[p.registro.estado] += 1;
  }

  function handleZoomIn() {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  }

  function handleZoomOut() {
    setZoom((z) => {
      const next = Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2)));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }

  function handleResetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handleRotar90() {
    const siguiente = (((rotacion + 90) % 360) as RotacionPlano);
    setRotacionLocal(siguiente);
    setPan({ x: 0, y: 0 });
    onRotarPlano?.(siguiente);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (modoAgregarPin) return;
    if ((e.target as HTMLElement).closest('button[data-pilote-pin="true"]')) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
    setArrastrando(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;

    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      origin.moved = true;
    }

    setPan({
      x: origin.panX + dx,
      y: origin.panY + dy,
    });
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const origin = dragOriginRef.current;
    if (origin && origin.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragOriginRef.current = null;
      setArrastrando(false);
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (!e.ctrlKey && zoom === 1) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    setZoom((z) => {
      const next = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Number((z + delta).toFixed(2)))
      );
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }

  function handleBlueprintClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!modoAgregarPin || !onAgregarPinEnCoordenada || !blueprintBoxRef.current) {
      return;
    }
    const rect = blueprintBoxRef.current.getBoundingClientRect();
    const viewX = Math.max(
      2,
      Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const viewY = Math.max(
      2,
      Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)
    );
    const { posX, posY } = invertirCoordPorRotacion(viewX, viewY, rotacion);
    onAgregarPinEnCoordenada(posX, posY);
    setModoAgregarPin(false);
  }

  // Compensación suave al hacer zoom: al acercar en celular los pines se mantienen
  // nítidos y compactos para separar pozos cercanos sin pisarse.
  const pinVisualScale = zoom > 1 ? Number((1 / Math.pow(zoom, 0.45)).toFixed(3)) : 1;

  const tieneImagenReal =
    (plano.tipo_fuente === 'imagen' || plano.tipo_fuente === 'pdf_renderizado') &&
    Boolean(plano.archivo_url);

  const pilotesConIncidencia = pilotes.filter(
    (p) => p.registro.estado === 'observado' || p.registro.estado === 'en_proceso'
  );

  // Estilo exacto del plano interior para llenar 100% sin deformarse al rotar 90°/270°
  const fondoStyle: React.CSSProperties = esRotacionImpar
    ? {
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: `${aspectBase * 100}%`,
        height: `${(1 / aspectBase) * 100}%`,
        transform: `translate(-50%, -50%) rotate(${rotacion}deg)`,
        transformOrigin: 'center center',
      }
    : {
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        transform: rotacion === 180 ? 'rotate(180deg)' : undefined,
        transformOrigin: 'center center',
      };

  return (
    <section
      aria-label="Visor interactivo del plano de replanteo"
      className="flex flex-col gap-3 sm:gap-4"
    >
      {/* Tarjeta principal del plano */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Barra de controles del visor */}
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F172A] text-[#F59E0B] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                {plano.nombre}
              </h2>
              <p className="text-[11px] font-medium text-slate-600 flex items-center gap-1.5">
                <span className="font-mono-tech font-semibold text-slate-700">
                  {plano.version}
                </span>
                <span>·</span>
                <span>Tocá un pozo para cargar medidas</span>
              </p>
            </div>
          </div>

          {/* Controles: Solo puntos, Rotar 90°, Agregar pin, Zoom */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Toggle Mostrar/Ocultar etiquetas (Solo puntos) */}
            <button
              id="btn-toggle-etiquetas"
              type="button"
              onClick={() => setMostrarEtiquetas((prev) => !prev)}
              aria-pressed={!mostrarEtiquetas}
              title={
                mostrarEtiquetas
                  ? 'Ocultar etiquetas (modo solo puntos)'
                  : 'Mostrar etiquetas de pozos'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                !mostrarEtiquetas
                  ? 'bg-[#0F172A] text-[#F59E0B] border-[#0F172A] shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>{mostrarEtiquetas ? 'Solo puntos' : 'Ver etiquetas'}</span>
            </button>

            {/* Botón Rotar 90° */}
            <button
              id="btn-rotar-90"
              type="button"
              onClick={handleRotar90}
              title="Rotar plano 90° en sentido horario"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                rotacion !== 0
                  ? 'bg-amber-100 text-amber-950 border-amber-400'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotar 90°</span>
              {rotacion !== 0 ? (
                <span className="font-mono-tech text-[10px] bg-white/90 px-1 rounded border border-amber-300">
                  {rotacion}°
                </span>
              ) : null}
            </button>

            {onAgregarPinEnCoordenada ? (
              <button
                id="btn-agregar-pin-plano"
                type="button"
                onClick={() => setModoAgregarPin((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  modoAgregarPin
                    ? 'bg-[#F59E0B] text-[#0F172A] border-amber-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
                title="Tocar sobre el plano para agregar un pilote nuevo"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {modoAgregarPin ? 'Tocá el plano...' : 'Agregar pin'}
                </span>
              </button>
            ) : null}

            {/* Controles de zoom */}
            <div className="inline-flex items-center bg-white rounded-lg border border-slate-300 shadow-xs overflow-hidden">
              <button
                id="btn-zoom-out"
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Alejar plano"
                className="p-1.5 sm:p-2 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="font-mono-tech text-xs font-bold text-[#0F172A] px-2 min-w-[46px] text-center border-x border-slate-200 select-none">
                {Math.round(zoom * 100)}%
              </span>
              <button
                id="btn-zoom-in"
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Acercar plano"
                className="p-1.5 sm:p-2 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                id="btn-zoom-reset"
                type="button"
                onClick={handleResetView}
                aria-label="Ajustar plano a pantalla"
                title="Ajustar plano"
                className="px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 border-l border-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ajustar</span>
              </button>
            </div>
          </div>
        </div>

        {/* Aviso si está activo modo agregar pin */}
        {modoAgregarPin ? (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-300 text-amber-950 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2">
            <span>
              Modo replanteo manual activo: tocá cualquier punto del plano para ubicar un nuevo pilote.
            </span>
            <button
              type="button"
              onClick={() => setModoAgregarPin(false)}
              className="text-xs font-bold underline cursor-pointer shrink-0"
            >
              Cancelar
            </button>
          </div>
        ) : null}

        {/* Área interactiva de plano + marcadores compactos calibrados en % */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`relative w-full bg-slate-100 overflow-hidden touch-none select-none ${
            modoAgregarPin
              ? 'cursor-crosshair'
              : arrastrando
                ? 'cursor-grabbing'
                : 'cursor-grab'
          }`}
        >
          <div className="p-2 sm:p-4 flex items-center justify-center min-h-[360px] sm:min-h-[500px] lg:min-h-[600px]">
            <div
              className="w-full max-w-[980px] transition-transform duration-150 ease-out origin-center flex items-center justify-center"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transitionProperty: arrastrando ? 'none' : 'transform',
              }}
            >
              {/* Contenedor calibrado: garantiza la relación de aspecto real exacta en cualquier pantalla y rotación */}
              <div
                ref={blueprintBoxRef}
                onClick={handleBlueprintClick}
                className="relative rounded-lg overflow-hidden shadow-md ring-1 ring-slate-300 bg-white"
                style={{
                  aspectRatio: String(aspectEfectivo),
                  width: `min(100%, calc(72vh * ${aspectEfectivo}))`,
                }}
              >
                {/* Capa de fondo del plano real (ocupando el 100% con object-contain) */}
                <div style={fondoStyle} className="pointer-events-none select-none">
                  {tieneImagenReal && plano.archivo_url ? (
                    <img
                      src={plano.archivo_url}
                      alt={plano.nombre}
                      draggable={false}
                      className="w-full h-full object-contain bg-white select-none pointer-events-none"
                    />
                  ) : plano.tipo_fuente === 'pdf_simulado' ? (
                    <SvgPdfSimulado
                      nombreArchivo={plano.archivo_nombre ?? plano.nombre}
                    />
                  ) : (
                    <SvgBlueprint template={plano.svg_template ?? 'torre_sur'} />
                  )}
                </div>

                {/* Capa de marcadores compactos tipo plano de obra (pos_x, pos_y calibrados en %) */}
                <div className="absolute inset-0 pointer-events-none">
                  {pilotes.map((pilote) => {
                    const estado = pilote.registro.estado;
                    const cfg = ESTADO_CONFIG[estado];
                    const seleccionado = piloteSeleccionadoId === pilote.id;
                    const atenuado =
                      filtroEstado !== 'todos' && filtroEstado !== estado;
                    const codigoCorto = acortarCodigoPilote(pilote.codigo);
                    const coordVista = transformarCoordPorRotacion(
                      pilote.pos_x,
                      pilote.pos_y,
                      rotacion
                    );

                    return (
                      <button
                        key={pilote.id}
                        id={`pin-pilote-${pilote.codigo}`}
                        type="button"
                        data-pilote-pin="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (modoAgregarPin) return;
                          onSeleccionarPilote(pilote);
                        }}
                        style={{
                          left: `${coordVista.x}%`,
                          top: `${coordVista.y}%`,
                          transform: `translate(-50%, -50%) scale(${pinVisualScale})`,
                        }}
                        aria-label={`Pilote ${codigoCorto}, estado ${cfg.label}, diámetro ${formatMetros(pilote.diametro_proyecto_m)}, profundidad ${formatMetros(pilote.profundidad_teorica_m)}`}
                        className={`group pointer-events-auto absolute w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-full bg-transparent cursor-pointer focus:outline-none transition-opacity duration-150 ${
                          seleccionado ? 'z-30' : 'z-10 hover:z-20'
                        } ${atenuado ? 'opacity-20' : 'opacity-100'}`}
                      >
                        {/* Marcador visual fino: 16px, borde de estado y relleno semitransparente para ver la cruz/eje debajo */}
                        <span
                          className={`relative w-4 h-4 rounded-full border-2 flex items-center justify-center transition-transform duration-150 ${cfg.markerBorder} ${cfg.markerFill} ${
                            seleccionado
                              ? 'scale-125 ring-2 ring-[#0F172A] ring-offset-1 bg-white/40'
                              : 'group-hover:scale-120 group-active:scale-95'
                          } ${
                            pilote.tiene_campana
                              ? 'shadow-[0_0_0_2px_rgba(15,23,42,0.28)]'
                              : ''
                          }`}
                        >
                          {/* Punto central mínimo de precisión */}
                          <span
                            aria-hidden="true"
                            className={`w-[3px] h-[3px] rounded-full ${cfg.markerDot}`}
                          />

                          {/* Micro-indicador de observado */}
                          {estado === 'observado' ? (
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-600 border border-white"
                            />
                          ) : null}
                        </span>

                        {/* Etiqueta compacta 9.5px debajo del círculo (ocultable con "Solo puntos") */}
                        {mostrarEtiquetas || seleccionado ? (
                          <span
                            data-pin-label="true"
                            className={`pointer-events-none absolute top-[calc(50%+10px)] left-1/2 -translate-x-1/2 font-mono-tech text-[9.5px] leading-none font-bold px-1 py-[1.5px] rounded-[3px] whitespace-nowrap border shadow-[0_1px_2px_rgba(15,23,42,0.2)] ${
                              seleccionado
                                ? 'bg-[#0F172A] text-[#F59E0B] border-[#0F172A]'
                                : 'bg-white/90 text-[#0F172A] border-slate-300/80'
                            }`}
                          >
                            {codigoCorto}
                          </span>
                        ) : null}

                        {/* Tooltip técnico rápido en escritorio */}
                        <span
                          role="tooltip"
                          className="pointer-events-none hidden sm:flex flex-col items-start gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#0F172A] text-white text-[11px] font-sans font-medium px-2.5 py-1.5 rounded-lg shadow-lg border border-slate-700 z-40"
                        >
                          <span className="font-bold text-[#F59E0B]">
                            {codigoCorto} · {cfg.label}
                          </span>
                          <span className="font-mono-tech text-[10px] text-slate-200">
                            Ø {pilote.diametro_proyecto_m.toFixed(2)}m · Prof.{' '}
                            {pilote.profundidad_teorica_m.toFixed(2)}m
                            {pilote.tiene_campana
                              ? ` · Camp. ${pilote.diametro_campana_proyecto_m?.toFixed(2)}m`
                              : ''}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Ayuda discreta de paneo */}
          <div className="absolute bottom-2.5 left-3 pointer-events-none hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-white/90 backdrop-blur-xs px-2.5 py-1 rounded-full border border-slate-200 shadow-xs">
            <Hand className="w-3 h-3 text-slate-500" />
            <span>Arrastrá para mover · + / - hasta 400% · Rotar 90°</span>
          </div>
        </div>

        {/* Leyenda de colores discreta e interactiva */}
        <div className="px-3 sm:px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setFiltroEstado('todos')}
              className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                filtroEstado === 'todos'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Todos ({pilotes.length})
            </button>

            {ESTADOS_ORDEN.map((estado) => {
              const cfg = ESTADO_CONFIG[estado];
              const activo = filtroEstado === estado;
              return (
                <button
                  key={estado}
                  type="button"
                  onClick={() =>
                    setFiltroEstado((prev) => (prev === estado ? 'todos' : estado))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    activo
                      ? `${cfg.badgeBg} ${cfg.badgeText} ${cfg.badgeBorder} ring-2 ring-offset-1 ring-slate-300`
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-3 h-3 rounded-full border-2 ${cfg.markerBorder} ${cfg.markerFill}`}
                  />
                  <span>{cfg.label}</span>
                  <span className="font-mono-tech text-[11px] opacity-80">
                    ({conteos[estado]})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full border-2 border-slate-600 shadow-[0_0_0_2px_rgba(15,23,42,0.28)] inline-block" />
              <span>Con campana</span>
            </span>
          </div>
        </div>
      </div>

      {/* Acceso rápido para operarios: pilotes activos u observados */}
      {pilotesConIncidencia.length > 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Atención rápida en campo (En proceso / Observados)
            </h3>
            <span className="text-xs font-mono-tech font-bold text-slate-500">
              {pilotesConIncidencia.length} pilote
              {pilotesConIncidencia.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {pilotesConIncidencia.map((p) => {
              const cfg = ESTADO_CONFIG[p.registro.estado];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSeleccionarPilote(p)}
                  className="text-left flex items-start gap-3 p-2.5 rounded-xl border border-slate-200 hover:border-[#0F172A] hover:bg-slate-50 transition-all cursor-pointer"
                >
                  <span
                    className={`w-9 h-9 rounded-lg font-mono-tech font-extrabold text-xs flex items-center justify-center shrink-0 ${cfg.pinBg} ${cfg.pinText}`}
                  >
                    {acortarCodigoPilote(p.codigo)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${cfg.badgeBg} ${cfg.badgeText} ${cfg.badgeBorder}`}
                      >
                        {cfg.label}
                      </span>
                      <span className="font-mono-tech text-[11px] text-slate-600 font-semibold">
                        Ø {p.diametro_proyecto_m.toFixed(2)}m ·{' '}
                        {p.profundidad_teorica_m.toFixed(2)}m
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 line-clamp-1">
                      {p.registro.observaciones || 'Sin observaciones cargadas'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
