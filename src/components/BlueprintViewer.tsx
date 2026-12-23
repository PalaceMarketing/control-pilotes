import {
  Crosshair,
  Expand,
  FileText,
  Hand,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  PlusCircle,
  RotateCw,
  Tag,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  EstadoPilote,
  PiloteConRegistro,
  Plano,
  RotacionPlano,
} from '../types/database';
import {
  ESTADO_CONFIG,
  ESTADOS_ORDEN,
  formatEtiquetaProfundidad,
  formatMetros,
  resolverCampanaRealizada,
} from '../utils/formatters';
import {
  acortarCodigoPilote,
  invertirCoordPorRotacion,
  transformarCoordPorRotacion,
} from '../utils/pdfRenderer';
import { autocentrarPinesEnPlano } from '../utils/snapToBorehole';
import { SvgBlueprint, SvgPdfSimulado } from './SvgBlueprints';

interface BlueprintViewerProps {
  plano: Plano;
  pilotes: PiloteConRegistro[];
  piloteSeleccionadoId: string | null;
  onSeleccionarPilote: (pilote: PiloteConRegistro) => void;
  onAgregarPinEnCoordenada?: (posX: number, posY: number) => void;
  onRotarPlano?: (nuevaRotacion: RotacionPlano) => void;
  onActualizarCoordenadas?: (
    actualizaciones: Array<{ id: string; pos_x: number; pos_y: number }>,
    mensajeToast?: string
  ) => void;
}

const MIN_ZOOM = 0.85;
const MAX_ZOOM = 8.0;
const ZOOM_STEP = 0.45;

function clampZoom(val: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(3))));
}

export function BlueprintViewer({
  plano,
  pilotes,
  piloteSeleccionadoId,
  onSeleccionarPilote,
  onAgregarPinEnCoordenada,
  onRotarPlano,
  onActualizarCoordenadas,
}: BlueprintViewerProps) {
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [arrastrando, setArrastrando] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState<EstadoPilote | 'todos'>('todos');
  const [modoAgregarPin, setModoAgregarPin] = useState(false);
  const [modoCalibrar, setModoCalibrar] = useState(false);
  const [centrandoVisor, setCentrandoVisor] = useState(false);
  const [mostrarEtiquetas, setMostrarEtiquetas] = useState(true);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [rotacionLocal, setRotacionLocal] = useState<RotacionPlano>(
    plano.rotacion_grados ?? 0
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const blueprintBoxRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // Medimos el contenedor del visor para escalar el tamaño CSS real del plano
  // (evita el difuminado de textura GPU que produce CSS transform: scale() en iOS Safari / Android)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    function actualizarMedida() {
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    }

    actualizarMedida();
    const observer = new ResizeObserver(actualizarMedida);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [pantallaCompleta]);

  // Bloqueo de scroll de fondo y soporte tecla Escape en modo pantalla completa
  useEffect(() => {
    if (!pantallaCompleta) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !piloteSeleccionadoId) {
        setPantallaCompleta(false);
        setView({ zoom: 1, x: 0, y: 0 });
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pantallaCompleta, piloteSeleccionadoId]);

  function togglePantallaCompleta() {
    setPantallaCompleta((prev) => {
      const siguiente = !prev;
      setView({ zoom: 1, x: 0, y: 0 });
      try {
        if (siguiente && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => {});
        } else if (!siguiente && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {
        // iOS Safari usa modo fullscreen CSS fixed inset-0 h-dvh
      }
      return siguiente;
    });
  }

  // Seguimiento de punteros activos (mouse + 1 o 2 dedos táctiles)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const singleDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  const rotacion: RotacionPlano = plano.rotacion_grados ?? rotacionLocal;
  const esRotacionImpar = rotacion === 90 || rotacion === 270;
  const aspectBase = plano.aspect_ratio > 0 ? plano.aspect_ratio : 1000 / 720;
  const aspectEfectivo = esRotacionImpar ? 1 / aspectBase : aspectBase;

  // Listeners nativos NO PASIVOS sobre el contenedor del plano para que
  // rueda del mouse, pinch del trackpad (ctrl+wheel) y pinch en iOS Safari
  // hagan zoom EXCLUSIVAMENTE en el plano y NUNCA en toda la página.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    function handleNativeWheel(e: WheelEvent) {
      // Capturar siempre rueda y pinch del trackpad sobre el visor
      e.preventDefault();
      e.stopPropagation();

      const rect = stage!.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);

      // Factor suave tanto para trackpad pinch (ctrlKey) como para rueda del mouse
      const intensity = e.ctrlKey ? 0.012 : 0.0022;
      const factor = Math.exp(-e.deltaY * intensity);

      setView((prev) => {
        const nextZoom = clampZoom(prev.zoom * factor);
        if (nextZoom <= 1.01 && prev.zoom >= nextZoom) {
          return { zoom: nextZoom, x: 0, y: 0 };
        }
        const bx = (cx - prev.x) / prev.zoom;
        const by = (cy - prev.y) / prev.zoom;
        return {
          zoom: nextZoom,
          x: cx - bx * nextZoom,
          y: cy - by * nextZoom,
        };
      });
    }

    function preventSafariGesture(e: Event) {
      e.preventDefault();
    }

    function handleTouchMovePrevent(e: TouchEvent) {
      // En móviles (iOS Safari / Android Chrome), impedir que 2 dedos hagan zoom a la página
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    }

    stage.addEventListener('wheel', handleNativeWheel, { passive: false });
    stage.addEventListener('touchmove', handleTouchMovePrevent, {
      passive: false,
    });
    stage.addEventListener('gesturestart', preventSafariGesture, {
      passive: false,
    } as AddEventListenerOptions);
    stage.addEventListener('gesturechange', preventSafariGesture, {
      passive: false,
    } as AddEventListenerOptions);
    stage.addEventListener('gestureend', preventSafariGesture, {
      passive: false,
    } as AddEventListenerOptions);

    return () => {
      stage.removeEventListener('wheel', handleNativeWheel);
      stage.removeEventListener('touchmove', handleTouchMovePrevent);
      stage.removeEventListener('gesturestart', preventSafariGesture);
      stage.removeEventListener('gesturechange', preventSafariGesture);
      stage.removeEventListener('gestureend', preventSafariGesture);
    };
  }, []);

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
    setView((prev) => {
      const nextZoom = clampZoom(prev.zoom + ZOOM_STEP);
      const ratio = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        x: prev.x * ratio,
        y: prev.y * ratio,
      };
    });
  }

  function handleZoomOut() {
    setView((prev) => {
      const nextZoom = clampZoom(prev.zoom - ZOOM_STEP);
      if (nextZoom <= 1) return { zoom: nextZoom, x: 0, y: 0 };
      const ratio = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        x: prev.x * ratio,
        y: prev.y * ratio,
      };
    });
  }

  function handleResetView() {
    setView({ zoom: 1, x: 0, y: 0 });
  }

  function handleRotar90() {
    const siguiente = (((rotacion + 90) % 360) as RotacionPlano);
    setRotacionLocal(siguiente);
    setView((prev) => ({ ...prev, x: 0, y: 0 }));
    onRotarPlano?.(siguiente);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (modoAgregarPin) return;
    if ((e.target as HTMLElement).closest('button[data-pilote-pin="true"]')) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      // Iniciar gesto pinch con 2 dedos exclusivamente sobre el plano
      singleDragRef.current = null;
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      pinchRef.current = {
        startDist: Math.max(dist, 10),
        startZoom: viewRef.current.zoom,
        startPanX: viewRef.current.x,
        startPanY: viewRef.current.y,
        startMidX: midX,
        startMidY: midY,
      };
      setArrastrando(true);
      return;
    }

    if (pointersRef.current.size === 1) {
      pinchRef.current = null;
      singleDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: viewRef.current.x,
        panY: viewRef.current.y,
      };
      setArrastrando(true);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Gesto de 2 dedos: zoom focal + desplazamiento simultáneo
    if (pointersRef.current.size === 2 && pinchRef.current && stageRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const pinch = pinchRef.current;
      const rect = stageRef.current.getBoundingClientRect();
      const startCx = pinch.startMidX - (rect.left + rect.width / 2);
      const startCy = pinch.startMidY - (rect.top + rect.height / 2);
      const currCx = midX - (rect.left + rect.width / 2);
      const currCy = midY - (rect.top + rect.height / 2);

      const nextZoom = clampZoom(pinch.startZoom * (dist / pinch.startDist));
      const bx = (startCx - pinch.startPanX) / pinch.startZoom;
      const by = (startCy - pinch.startPanY) / pinch.startZoom;

      setView({
        zoom: nextZoom,
        x: currCx - bx * nextZoom,
        y: currCy - by * nextZoom,
      });
      return;
    }

    // Arrastre con 1 dedo o mouse
    const drag = singleDragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      setView((prev) => ({
        ...prev,
        x: drag.panX + dx,
        y: drag.panY + dy,
      }));
    }
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (pointersRef.current.size === 1) {
      // Transición limpia de 2 dedos -> 1 dedo sin saltos
      const [remId, remPt] = Array.from(pointersRef.current.entries())[0];
      singleDragRef.current = {
        pointerId: remId,
        startX: remPt.x,
        startY: remPt.y,
        panX: viewRef.current.x,
        panY: viewRef.current.y,
      };
      return;
    }

    singleDragRef.current = null;
    setArrastrando(false);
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

  const { zoom, x: panX, y: panY } = view;

  // Como ahora escalamos el tamaño CSS real del plano (width/height = base * zoom) en lugar de
  // CSS transform:scale(), los pines se renderizan siempre a 1:1 nativo y jamás se borronean ni agrandan de más.
  const pinVisualScale =
    zoom > 1.5 ? Number(Math.min(1.18, 1 + (zoom - 1.5) * 0.04).toFixed(3)) : 1;

  // Dimensiones base ajustadas al contenedor real del visor (normal o pantalla completa)
  const stagePad = pantallaCompleta ? 8 : 12;
  const availW = Math.max(240, stageSize.width - stagePad * 2);
  const availH = Math.max(240, stageSize.height - stagePad * 2);
  let planoBaseW = availW;
  let planoBaseH = planoBaseW / aspectEfectivo;
  if (planoBaseH > availH) {
    planoBaseH = availH;
    planoBaseW = planoBaseH * aspectEfectivo;
  }
  const tieneMedidaStage = stageSize.width > 0 && stageSize.height > 0;
  const planoAnchoPx = Math.max(120, Math.round(planoBaseW * zoom));
  const planoAltoPx = Math.max(120, Math.round(planoBaseH * zoom));

  const tieneImagenReal =
    (plano.tipo_fuente === 'imagen' || plano.tipo_fuente === 'pdf_renderizado') &&
    Boolean(plano.archivo_url);

  const pilotesConIncidencia = pilotes.filter(
    (p) => p.registro.estado === 'observado' || p.registro.estado === 'en_proceso'
  );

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
      {/* Tarjeta principal del plano (se expande a pantalla completa en z-40 para dejar PiloteSheet z-50 encima) */}
      <div
        id="contenedor-visor-plano"
        className={
          pantallaCompleta
            ? 'fixed inset-0 z-40 h-dvh w-dvw bg-slate-100 flex flex-col overflow-hidden'
            : 'bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col'
        }
      >
        {/* Barra de controles del visor */}
        <div
          className={`px-3 sm:px-4 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            pantallaCompleta
              ? 'py-2 bg-[#0F172A] text-white border-slate-800'
              : 'py-2.5 sm:py-3 bg-slate-50/80 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                pantallaCompleta
                  ? 'bg-[#F59E0B] text-[#0F172A]'
                  : 'bg-[#0F172A] text-[#F59E0B]'
              }`}
            >
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                className={`text-xs sm:text-sm font-bold truncate ${
                  pantallaCompleta ? 'text-white' : 'text-[#0F172A]'
                }`}
              >
                {plano.nombre}
              </h2>
              <p
                className={`text-[11px] font-medium flex items-center gap-1.5 ${
                  pantallaCompleta ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                <span
                  className={`font-mono-tech font-semibold ${
                    pantallaCompleta ? 'text-[#F59E0B]' : 'text-slate-700'
                  }`}
                >
                  {plano.version}
                </span>
                <span>·</span>
                <span className="truncate">Tocá un pozo para cargar medidas</span>
              </p>
            </div>
          </div>

          {/* Controles: Solo puntos, Rotar 90°, Calibrar, Agregar pin, Zoom, Pantalla completa */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
                  ? 'bg-[#F59E0B] text-[#0F172A] border-amber-500 shadow-xs'
                  : pantallaCompleta
                    ? 'bg-slate-800 text-slate-100 border-slate-700 hover:bg-slate-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>{mostrarEtiquetas ? 'Solo puntos' : 'Ver etiquetas'}</span>
            </button>

            <button
              id="btn-rotar-90"
              type="button"
              onClick={handleRotar90}
              title="Rotar plano 90° en sentido horario"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                rotacion !== 0
                  ? 'bg-amber-100 text-amber-950 border-amber-400'
                  : pantallaCompleta
                    ? 'bg-slate-800 text-slate-100 border-slate-700 hover:bg-slate-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className={pantallaCompleta ? 'hidden sm:inline' : ''}>
                Rotar 90°
              </span>
              {rotacion !== 0 ? (
                <span className="font-mono-tech text-[10px] bg-white/90 text-[#0F172A] px-1 rounded border border-amber-300">
                  {rotacion}°
                </span>
              ) : null}
            </button>

            {onActualizarCoordenadas && tieneImagenReal ? (
              <button
                id="btn-calibrar-visor"
                type="button"
                onClick={() => {
                  setModoAgregarPin(false);
                  setModoCalibrar((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  modoCalibrar
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                    : pantallaCompleta
                      ? 'bg-slate-800 text-slate-100 border-slate-700 hover:bg-slate-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
                title="Centrar o arrastrar pines sobre los círculos reales del plano"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{modoCalibrar ? 'Calibrando' : 'Calibrar'}</span>
              </button>
            ) : null}

            {onAgregarPinEnCoordenada ? (
              <button
                id="btn-agregar-pin-plano"
                type="button"
                onClick={() => {
                  setModoCalibrar(false);
                  setModoAgregarPin((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  modoAgregarPin
                    ? 'bg-[#F59E0B] text-[#0F172A] border-amber-600 shadow-sm'
                    : pantallaCompleta
                      ? 'bg-slate-800 text-slate-100 border-slate-700 hover:bg-slate-700'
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

            {!pantallaCompleta ? (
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
                <span
                  id="zoom-porcentaje"
                  className="font-mono-tech text-xs font-bold text-[#0F172A] px-2 min-w-[46px] text-center border-x border-slate-200 select-none"
                >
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
            ) : null}

            {/* Botón Pantalla Completa / Salir */}
            <button
              id={
                pantallaCompleta
                  ? 'btn-salir-pantalla-completa'
                  : 'btn-pantalla-completa'
              }
              type="button"
              onClick={togglePantallaCompleta}
              title={
                pantallaCompleta
                  ? 'Salir de pantalla completa'
                  : 'Abrir plano en pantalla completa'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer ${
                pantallaCompleta
                  ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] border-amber-500 shadow-sm'
                  : 'bg-[#0F172A] hover:bg-slate-800 text-white border-[#0F172A] shadow-xs'
              }`}
            >
              {pantallaCompleta ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Salir</span>
                </>
              ) : (
                <>
                  <Expand className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Pantalla completa</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Aviso si está activo modo calibración en Vista Obra */}
        {modoCalibrar && tieneImagenReal && plano.archivo_url ? (
          <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-300 text-emerald-950 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              Modo calibración: arrastrá cualquier pozo a su centro exacto o tocá Auto-centrar.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                id="btn-autocentrar-visor"
                type="button"
                disabled={centrandoVisor}
                onClick={async () => {
                  if (!plano.archivo_url || !onActualizarCoordenadas) return;
                  setCentrandoVisor(true);
                  try {
                    const res = await autocentrarPinesEnPlano(
                      plano.archivo_url,
                      pilotes,
                      4.2
                    );
                    const cambios: Array<{
                      id: string;
                      pos_x: number;
                      pos_y: number;
                    }> = [];
                    pilotes.forEach((p, idx) => {
                      if (res[idx]?.centrado) {
                        cambios.push({
                          id: p.id,
                          pos_x: res[idx].pos_x,
                          pos_y: res[idx].pos_y,
                        });
                      }
                    });
                    if (cambios.length > 0) {
                      onActualizarCoordenadas(
                        cambios,
                        `${cambios.length} pozos centrados sobre círculos del plano`
                      );
                    }
                  } finally {
                    setCentrandoVisor(false);
                  }
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>
                  {centrandoVisor ? 'Centrando...' : 'Auto-centrar todos'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setModoCalibrar(false)}
                className="text-xs font-bold underline cursor-pointer"
              >
                Listo
              </button>
            </div>
          </div>
        ) : null}

        {/* Aviso si está activo modo agregar pin */}
        {modoAgregarPin ? (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-300 text-amber-950 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 shrink-0">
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

        {/* Área interactiva de plano aislada: wheel / pinch / drag solo afectan al plano */}
        <div
          id="visor-plano-stage"
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className={`relative w-full bg-slate-100 overflow-hidden touch-none overscroll-contain select-none flex items-center justify-center ${
            pantallaCompleta
              ? 'flex-1 min-h-0'
              : 'h-[58dvh] min-h-[380px] sm:h-[64dvh] lg:h-[68dvh]'
          } ${
            modoAgregarPin
              ? 'cursor-crosshair'
              : arrastrando
                ? 'cursor-grabbing'
                : 'cursor-grab'
          }`}
        >
          {/* Solo translate3d (sin scale) para que el navegador renderice la imagen a resolución real nítida */}
          <div
            className="shrink-0 flex items-center justify-center"
            style={{
              transform: `translate3d(${panX}px, ${panY}px, 0)`,
              transition: arrastrando ? 'none' : 'transform 90ms ease-out',
            }}
          >
            {/* Contenedor calibrado a píxeles reales escalados por zoom (nitidez 4K en iPhone y Android) */}
            <div
              ref={blueprintBoxRef}
              onClick={handleBlueprintClick}
              className="relative shrink-0 rounded-lg overflow-hidden shadow-md ring-1 ring-slate-300 bg-white"
              style={
                tieneMedidaStage
                  ? {
                      width: `${planoAnchoPx}px`,
                      height: `${planoAltoPx}px`,
                    }
                  : {
                      aspectRatio: String(aspectEfectivo),
                      width: `min(100%, calc(60dvh * ${aspectEfectivo}))`,
                    }
              }
            >
              {/* Capa de fondo del plano real (ocupando el 100% con object-contain) */}
              <div style={fondoStyle} className="pointer-events-none select-none">
                {tieneImagenReal && plano.archivo_url ? (
                  <img
                    src={plano.archivo_url}
                    alt={plano.nombre}
                    draggable={false}
                    loading="eager"
                    decoding="sync"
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
                    const conCampanaReal = resolverCampanaRealizada(
                      pilote,
                      pilote.registro
                    );
                    const etiquetaProfundidad = formatEtiquetaProfundidad(
                      pilote.registro.profundidad_real_m,
                      conCampanaReal
                    );
                    const coordVista = transformarCoordPorRotacion(
                      pilote.pos_x,
                      pilote.pos_y,
                      rotacion
                    );

                    const badgeProfClases =
                      estado === 'terminado'
                        ? 'bg-emerald-50/95 text-emerald-950 border-emerald-500/85'
                        : estado === 'en_proceso'
                          ? 'bg-amber-50/95 text-amber-950 border-amber-500/85'
                          : estado === 'observado'
                            ? 'bg-red-50/95 text-red-950 border-red-500/85'
                            : 'bg-white/95 text-[#0F172A] border-slate-300';

                    return (
                      <button
                        key={pilote.id}
                        id={`pin-pilote-${pilote.codigo}`}
                        type="button"
                        data-pilote-pin="true"
                        onPointerDown={(e) => {
                          if (!modoCalibrar) return;
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          if (
                            !modoCalibrar ||
                            !onActualizarCoordenadas ||
                            !e.currentTarget.hasPointerCapture(e.pointerId) ||
                            !blueprintBoxRef.current
                          ) {
                            return;
                          }
                          const rect =
                            blueprintBoxRef.current.getBoundingClientRect();
                          const vx = Math.max(
                            2,
                            Math.min(
                              98,
                              ((e.clientX - rect.left) / rect.width) * 100
                            )
                          );
                          const vy = Math.max(
                            2,
                            Math.min(
                              98,
                              ((e.clientY - rect.top) / rect.height) * 100
                            )
                          );
                          const { posX, posY } = invertirCoordPorRotacion(
                            vx,
                            vy,
                            rotacion
                          );
                          onActualizarCoordenadas([
                            { id: pilote.id, pos_x: posX, pos_y: posY },
                          ]);
                        }}
                        onPointerUp={(e) => {
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (modoAgregarPin || modoCalibrar) return;
                          onSeleccionarPilote(pilote);
                        }}
                        style={{
                          left: `${coordVista.x}%`,
                          top: `${coordVista.y}%`,
                          transform: `translate(-50%, -50%) scale(${pinVisualScale})`,
                        }}
                        aria-label={`Pilote ${codigoCorto}, estado ${cfg.label}${etiquetaProfundidad ? `, final ${etiquetaProfundidad}` : ''}, diámetro ${formatMetros(pilote.diametro_proyecto_m)}, profundidad teórica ${formatMetros(pilote.profundidad_teorica_m)}`}
                        className={`group pointer-events-auto absolute w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-full bg-transparent focus:outline-none transition-opacity duration-150 ${
                          modoCalibrar
                            ? 'cursor-grab active:cursor-grabbing touch-none'
                            : 'cursor-pointer'
                        } ${
                          seleccionado ? 'z-30' : 'z-10 hover:z-20'
                        } ${atenuado ? 'opacity-20' : 'opacity-100'}`}
                      >
                        {/* Profundidad final sobre el círculo: ej. "9.5m c/c" o "9.5m s/c" */}
                        {etiquetaProfundidad && (mostrarEtiquetas || seleccionado) ? (
                          <span
                            data-pin-depth-label="true"
                            className={`pointer-events-none absolute bottom-[calc(50%+10px)] left-1/2 -translate-x-1/2 font-mono-tech text-[9px] leading-none font-extrabold px-1 py-[1.5px] rounded-[3px] whitespace-nowrap border shadow-[0_1px_2px_rgba(15,23,42,0.22)] ${badgeProfClases}`}
                          >
                            {etiquetaProfundidad}
                          </span>
                        ) : null}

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
                          <span
                            aria-hidden="true"
                            className={`w-[3px] h-[3px] rounded-full ${cfg.markerDot}`}
                          />
                          {estado === 'observado' ? (
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-600 border border-white"
                            />
                          ) : null}
                        </span>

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

                        <span
                          role="tooltip"
                          className="pointer-events-none hidden sm:flex flex-col items-start gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-5 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#0F172A] text-white text-[11px] font-sans font-medium px-2.5 py-1.5 rounded-lg shadow-lg border border-slate-700 z-40"
                        >
                          <span className="font-bold text-[#F59E0B]">
                            {codigoCorto} · {cfg.label}
                            {etiquetaProfundidad ? ` · ${etiquetaProfundidad}` : ''}
                          </span>
                          <span className="font-mono-tech text-[10px] text-slate-200">
                            Ø {Math.round(pilote.diametro_proyecto_m * 100)} cm · Teór.{' '}
                            {pilote.profundidad_teorica_m.toFixed(2)}m
                            {pilote.tiene_campana && pilote.diametro_campana_proyecto_m
                              ? ` · Camp. ${Math.round(pilote.diametro_campana_proyecto_m * 100)} cm`
                              : ''}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

          <div className="absolute bottom-2.5 left-3 pointer-events-none inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-white/90 backdrop-blur-xs px-2.5 py-1 rounded-full border border-slate-200 shadow-xs">
            <Hand className="w-3 h-3 text-slate-500" />
            <span className="hidden sm:inline">
              Rueda o pellizco sobre el plano para zoom · Arrastrá para mover
            </span>
            <span className="sm:hidden">Pellizcá para zoom · Arrastrá</span>
          </div>

          {/* Controles flotantes en esquina inferior derecha (accesibles con el pulgar en celular) */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-2.5 right-3 z-20 flex items-center gap-1.5"
          >
            {pantallaCompleta ? (
              <div className="inline-flex items-center bg-[#0F172A]/95 text-white rounded-xl border border-slate-700 shadow-lg overflow-hidden">
                <button
                  id="btn-zoom-out-fs"
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Alejar plano"
                  className="p-2.5 text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span
                  id="zoom-porcentaje-fs"
                  className="font-mono-tech text-xs font-extrabold text-[#F59E0B] px-2 min-w-[48px] text-center border-x border-slate-700 select-none"
                >
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  id="btn-zoom-in-fs"
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Acercar plano"
                  className="p-2.5 text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  id="btn-zoom-reset-fs"
                  type="button"
                  onClick={handleResetView}
                  aria-label="Ajustar plano a pantalla"
                  title="Ajustar plano"
                  className="px-2.5 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 border-l border-slate-700 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                id="btn-pantalla-completa-flotante"
                type="button"
                onClick={togglePantallaCompleta}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F172A]/95 hover:bg-slate-800 text-white text-xs font-extrabold border border-slate-700 shadow-md cursor-pointer transition-colors"
              >
                <Expand className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Pantalla completa</span>
              </button>
            )}
          </div>
        </div>

        {/* Leyenda de colores discreta e interactiva */}
        <div
          className={`px-3 sm:px-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            pantallaCompleta ? 'py-1.5' : 'py-2.5'
          }`}
        >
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
