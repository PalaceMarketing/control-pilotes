import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Cpu,
  Crosshair,
  FileUp,
  Loader2,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  ScanLine,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import samplePdfUrl from '../assets/EST_01_muestra.pdf?url';
import {
  consultarEstadoIA,
  escanearPlanoConGemini,
  rasterizarSvgABase64Png,
  type EstadoIA,
} from '../services/aiBlueprintService';
import type { NuevoPiloteInput, Plano } from '../types/database';
import {
  acortarCodigoPilote,
  renderizarPdfAImagen,
  rotarImagenDataUrl90,
  transformarCoordPorRotacion,
} from '../utils/pdfRenderer';
import { autocentrarPinesEnPlano } from '../utils/snapToBorehole';
import { SvgPdfSimulado } from './SvgBlueprints';

interface BlueprintScanModalProps {
  abierto: boolean;
  obraNombre: string;
  onCerrar: () => void;
  onAplicarPlano: (
    planoNuevo: Omit<Plano, 'id' | 'obra_id' | 'actualizado_en'>,
    pilotesDetectados: NuevoPiloteInput[]
  ) => Promise<void>;
}

interface PinBorrador extends NuevoPiloteInput {
  tempId: string;
}

const PILOTES_DEMO_FALLBACK: Omit<PinBorrador, 'tempId'>[] = [
  { codigo: 'P1', eje_x: 'A', eje_y: '1', pos_x: 20, pos_y: 26.4, diametro_proyecto_m: 0.5, tiene_campana: true, diametro_campana_proyecto_m: 1.0, profundidad_teorica_m: 9.5 },
  { codigo: 'P2', eje_x: 'B', eje_y: '1', pos_x: 40, pos_y: 26.4, diametro_proyecto_m: 0.5, tiene_campana: false, diametro_campana_proyecto_m: null, profundidad_teorica_m: 9.0 },
  { codigo: 'P3', eje_x: 'C', eje_y: '1', pos_x: 60, pos_y: 26.4, diametro_proyecto_m: 0.5, tiene_campana: false, diametro_campana_proyecto_m: null, profundidad_teorica_m: 9.0 },
  { codigo: 'P4', eje_x: 'D', eje_y: '1', pos_x: 80, pos_y: 26.4, diametro_proyecto_m: 0.5, tiene_campana: true, diametro_campana_proyecto_m: 1.0, profundidad_teorica_m: 9.5 },
  { codigo: 'P5', eje_x: 'A', eje_y: '2', pos_x: 20, pos_y: 50, diametro_proyecto_m: 0.6, tiene_campana: true, diametro_campana_proyecto_m: 1.2, profundidad_teorica_m: 10.5 },
  { codigo: 'P6', eje_x: 'B', eje_y: '2', pos_x: 40, pos_y: 50, diametro_proyecto_m: 0.6, tiene_campana: true, diametro_campana_proyecto_m: 1.2, profundidad_teorica_m: 10.5 },
  { codigo: 'P7', eje_x: 'C', eje_y: '2', pos_x: 60, pos_y: 50, diametro_proyecto_m: 0.6, tiene_campana: true, diametro_campana_proyecto_m: 1.2, profundidad_teorica_m: 10.5 },
  { codigo: 'P8', eje_x: 'D', eje_y: '2', pos_x: 80, pos_y: 50, diametro_proyecto_m: 0.6, tiene_campana: true, diametro_campana_proyecto_m: 1.2, profundidad_teorica_m: 10.5 },
  { codigo: 'P9', eje_x: 'A', eje_y: '3', pos_x: 20, pos_y: 73.6, diametro_proyecto_m: 0.4, tiene_campana: false, diametro_campana_proyecto_m: null, profundidad_teorica_m: 8.5 },
  { codigo: 'P10', eje_x: 'B', eje_y: '3', pos_x: 40, pos_y: 73.6, diametro_proyecto_m: 0.5, tiene_campana: false, diametro_campana_proyecto_m: null, profundidad_teorica_m: 9.0 },
  { codigo: 'P11', eje_x: 'C', eje_y: '3', pos_x: 60, pos_y: 73.6, diametro_proyecto_m: 0.5, tiene_campana: false, diametro_campana_proyecto_m: null, profundidad_teorica_m: 9.0 },
  { codigo: 'P12', eje_x: 'D', eje_y: '3', pos_x: 80, pos_y: 73.6, diametro_proyecto_m: 0.4, tiene_campana: false, diametro_campana_proyecto_m: null, profundidad_teorica_m: 8.5 },
];

export function BlueprintScanModal({
  abierto,
  obraNombre,
  onCerrar,
  onAplicarPlano,
}: BlueprintScanModalProps) {
  const [estadoIA, setEstadoIA] = useState<EstadoIA>({
    configurado: false,
    modelo: '',
  });
  const [archivoNombre, setArchivoNombre] = useState<string | null>(null);
  const [tipoArchivo, setTipoArchivo] = useState<
    'imagen' | 'pdf_renderizado' | 'pdf_simulado' | null
  >(null);
  const [mimeTypeReal, setMimeTypeReal] = useState<string | null>(null);
  const [archivoBase64, setArchivoBase64] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] = useState<number>(1000 / 720);
  const [renderizandoPdf, setRenderizandoPdf] = useState(false);

  const [escaneando, setEscaneando] = useState(false);
  const [pasoEscaneo, setPasoEscaneo] = useState('');
  const [resumenIA, setResumenIA] = useState<string | null>(null);
  const [errorIA, setErrorIA] = useState<string | null>(null);
  const [progresoEscaneo, setProgresoEscaneo] = useState(0);

  const [pines, setPines] = useState<PinBorrador[]>([]);
  const [pinSeleccionadoId, setPinSeleccionadoId] = useState<string | null>(null);
  const [modoManual, setModoManual] = useState(false);
  const [mostrarEtiquetas, setMostrarEtiquetas] = useState(true);
  const [aplicando, setAplicando] = useState(false);

  const [modalView, setModalView] = useState({ zoom: 1, x: 0, y: 0 });
  const [arrastrandoModal, setArrastrandoModal] = useState(false);
  const [centrandoPines, setCentrandoPines] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const modalStageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const previewUrlRef = useRef<string | null>(previewUrl);
  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);
  const modalViewRef = useRef(modalView);
  useEffect(() => {
    modalViewRef.current = modalView;
  }, [modalView]);
  const modalPointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const modalDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const modalPinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    void consultarEstadoIA().then((st) => {
      if (activo) setEstadoIA(st);
    });
    return () => {
      activo = false;
    };
  }, [abierto]);

  useEffect(() => {
    const stage = modalStageRef.current;
    if (!abierto || !stage || !archivoNombre) return;

    const clampModalZoom = (z: number) =>
      Math.min(4.5, Math.max(0.9, Number(z.toFixed(3))));

    function onWheel(e: WheelEvent) {
      e.preventDefault();
      e.stopPropagation();
      const rect = stage!.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);
      const intensity = e.ctrlKey ? 0.012 : 0.0022;
      const factor = Math.exp(-e.deltaY * intensity);

      setModalView((prev) => {
        const nextZoom = clampModalZoom(prev.zoom * factor);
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

    function preventGesture(e: Event) {
      e.preventDefault();
    }

    function onTouchMove(e: TouchEvent) {
      if (e.touches.length >= 2) e.preventDefault();
    }

    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('gesturestart', preventGesture, {
      passive: false,
    } as AddEventListenerOptions);
    stage.addEventListener('gesturechange', preventGesture, {
      passive: false,
    } as AddEventListenerOptions);
    stage.addEventListener('gestureend', preventGesture, {
      passive: false,
    } as AddEventListenerOptions);

    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('gesturestart', preventGesture);
      stage.removeEventListener('gesturechange', preventGesture);
      stage.removeEventListener('gestureend', preventGesture);
    };
  }, [abierto, archivoNombre, renderizandoPdf]);

  if (!abierto) return null;

  const pinSeleccionado =
    pines.find((p) => p.tempId === pinSeleccionadoId) ?? null;

  async function procesarArchivoPlano(file: File): Promise<{
    nombre: string;
    mimeType: string;
    base64: string;
  } | null> {
    setArchivoNombre(file.name);
    setPines([]);
    setPinSeleccionadoId(null);
    setResumenIA(null);
    setErrorIA(null);
    setPasoEscaneo('');
    setProgresoEscaneo(0);

    const esPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');

    if (esPdf) {
      setRenderizandoPdf(true);
      setPreviewUrl(null);
      try {
        const rendered = await renderizarPdfAImagen(file, 1);
        setTipoArchivo('pdf_renderizado');
        setPreviewUrl(rendered.previewDataUrl);
        setArchivoBase64(rendered.geminiBase64);
        setMimeTypeReal(rendered.geminiMimeType);
        setAspectRatio(rendered.aspectRatio);
        return {
          nombre: file.name,
          mimeType: rendered.geminiMimeType,
          base64: rendered.geminiBase64,
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo renderizar el archivo PDF.';
        setErrorIA(msg);
        setTipoArchivo(null);
        setArchivoNombre(null);
        return null;
      } finally {
        setRenderizandoPdf(false);
      }
    }

    // Imagen real (PNG / JPG / WEBP)
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') {
          resolve(null);
          return;
        }
        const dataUrl = reader.result;
        const base64 = dataUrl.split(',')[1] || '';
        const mime = file.type || 'image/png';
        setTipoArchivo('imagen');
        setMimeTypeReal(mime);
        setArchivoBase64(base64);
        setPreviewUrl(dataUrl);

        const img = new Image();
        img.onload = () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setAspectRatio(img.naturalWidth / img.naturalHeight);
          }
        };
        img.src = dataUrl;
        resolve({ nombre: file.name, mimeType: mime, base64 });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  async function handleSeleccionarArchivo(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await procesarArchivoPlano(file);
  }

  async function handleRotarPreview90() {
    if (!previewUrl || escaneando || renderizandoPdf) return;
    setRenderizandoPdf(true);
    try {
      const rotada = await rotarImagenDataUrl90(previewUrl);
      setPreviewUrl(rotada.dataUrl);
      setArchivoBase64(rotada.geminiBase64);
      setMimeTypeReal(rotada.geminiMimeType);
      setAspectRatio(rotada.aspectRatio);
      // Si ya había pines cargados, rotamos sus coordenadas 90° horarios en sincronía
      setPines((prev) =>
        prev.map((pin) => {
          const next = transformarCoordPorRotacion(pin.pos_x, pin.pos_y, 90);
          return { ...pin, pos_x: next.x, pos_y: next.y };
        })
      );
    } catch (err) {
      setErrorIA(
        err instanceof Error ? err.message : 'No se pudo rotar el plano.'
      );
    } finally {
      setRenderizandoPdf(false);
    }
  }

  async function handleCargarMuestra(): Promise<{
    nombre: string;
    mimeType: string;
    base64: string;
  } | null> {
    setErrorIA(null);
    setRenderizandoPdf(true);
    try {
      const resp = await fetch(samplePdfUrl);
      if (!resp.ok) throw new Error('No se pudo descargar el PDF de muestra.');
      const blob = await resp.blob();
      const file = new File([blob], 'EST 01.pdf', { type: 'application/pdf' });
      return await procesarArchivoPlano(file);
    } catch (err) {
      setRenderizandoPdf(false);
      setErrorIA(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el plano PDF de muestra.'
      );
      return null;
    }
  }

  async function ejecutarEscaneoIA() {
    setErrorIA(null);
    setResumenIA(null);
    setModoManual(false);

    let nombreActual = archivoNombre;
    let mimeParaEnviar = mimeTypeReal;
    let base64ParaEnviar = archivoBase64;

    if (!nombreActual || !base64ParaEnviar) {
      const cargado = await handleCargarMuestra();
      if (!cargado) return;
      nombreActual = cargado.nombre;
      mimeParaEnviar = cargado.mimeType;
      base64ParaEnviar = cargado.base64;
    }

    setEscaneando(true);
    setProgresoEscaneo(18);
    setPasoEscaneo(
      estadoIA.configurado
        ? `Preparando plano real para análisis con ${estadoIA.modelo}...`
        : 'Analizando escala y ejes estructurales (modo simulación)...'
    );

    if (estadoIA.configurado) {
      try {
        if (!base64ParaEnviar || !mimeParaEnviar) {
          await new Promise((r) => window.setTimeout(r, 80));
          const svgEl = canvasRef.current?.querySelector('svg');
          if (svgEl) {
            const raster = await rasterizarSvgABase64Png(svgEl);
            mimeParaEnviar = raster.mimeType;
            base64ParaEnviar = raster.dataBase64;
          }
        }

        if (!base64ParaEnviar || !mimeParaEnviar) {
          throw new Error('No se pudo leer el contenido visual del plano.');
        }

        setProgresoEscaneo(52);
        setPasoEscaneo(
          `Consultando Gemini Vision (${estadoIA.modelo}) sobre el plano real...`
        );

        const resultado = await escanearPlanoConGemini(
          {
            mimeType: mimeParaEnviar,
            dataBase64: base64ParaEnviar,
            archivoNombre: nombreActual,
            modoApi: estadoIA.modoApi ?? 'sync',
          },
          (paso, progreso) => {
            setPasoEscaneo(paso);
            setProgresoEscaneo(progreso);
          }
        );

        setProgresoEscaneo(90);
        setPasoEscaneo(
          'Ajustando cada pin al centro exacto de los círculos del plano...'
        );

        let detectados: PinBorrador[] = resultado.pilotes.map((p, i) => ({
          ...p,
          codigo: acortarCodigoPilote(p.codigo),
          tempId: `gemini-${Date.now()}-${i}`,
        }));

        let cantCentrados = 0;
        const imgParaCentrar = previewUrlRef.current;
        if (imgParaCentrar && detectados.length > 0) {
          try {
            const centrados = await autocentrarPinesEnPlano(
              imgParaCentrar,
              detectados,
              3.8
            );
            detectados = detectados.map((pin, idx) => {
              const res = centrados[idx];
              if (res?.centrado) {
                cantCentrados += 1;
                return { ...pin, pos_x: res.pos_x, pos_y: res.pos_y };
              }
              return pin;
            });
          } catch {
            // Si falla el ajuste óptico local, conservamos las coordenadas de Gemini
          }
        }

        setProgresoEscaneo(100);
        setPines(detectados);
        setPinSeleccionadoId(detectados[0]?.tempId ?? null);
        setResumenIA(resultado.resumen);
        setPasoEscaneo(
          cantCentrados > 0
            ? `Gemini (${resultado.modelo}) detectó ${detectados.length} pozos · ${cantCentrados} centrados en círculos CAD.`
            : `Gemini (${resultado.modelo}) detectó ${detectados.length} pozo${detectados.length === 1 ? '' : 's'}.`
        );
        setEscaneando(false);
        return;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo completar la consulta a Gemini API.';
        setErrorIA(msg);
        setPasoEscaneo('Error en el escaneo con IA.');
        setProgresoEscaneo(0);
        setEscaneando(false);
        return;
      }
    }

    // Fallback simulado si no hay GEMINI_API_KEY configurada
    window.setTimeout(() => {
      setProgresoEscaneo(56);
      setPasoEscaneo('Detectando pozos y códigos de pilotes...');
    }, 550);

    window.setTimeout(() => {
      const detectados: PinBorrador[] = PILOTES_DEMO_FALLBACK.map((p, i) => ({
        ...p,
        tempId: `sim-${Date.now()}-${i}`,
      }));
      setPines(detectados);
      setPinSeleccionadoId(detectados[0].tempId);
      setProgresoEscaneo(100);
      setPasoEscaneo(`Escaneo simulado: ${detectados.length} pilotes detectados.`);
      setEscaneando(false);
    }, 1250);
  }

  function handleClickCanvas(e: React.MouseEvent<HTMLDivElement>) {
    if (!modoManual || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const posX = Math.max(
      2,
      Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const posY = Math.max(
      2,
      Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)
    );

    const nuevoNumero = pines.length + 1;
    const nuevoPin: PinBorrador = {
      tempId: `manual-${Date.now()}`,
      codigo: `P${nuevoNumero}`,
      eje_x: 'P',
      eje_y: String(nuevoNumero),
      pos_x: Number(posX.toFixed(2)),
      pos_y: Number(posY.toFixed(2)),
      diametro_proyecto_m: 0.5,
      tiene_campana: false,
      diametro_campana_proyecto_m: null,
      profundidad_teorica_m: 9.0,
    };
    setPines((prev) => [...prev, nuevoPin]);
    setPinSeleccionadoId(nuevoPin.tempId);
    setModoManual(false);
  }

  function actualizarPinSeleccionado(patch: Partial<PinBorrador>) {
    if (!pinSeleccionadoId) return;
    setPines((prev) =>
      prev.map((p) => (p.tempId === pinSeleccionadoId ? { ...p, ...patch } : p))
    );
  }

  function eliminarPinSeleccionado() {
    if (!pinSeleccionadoId) return;
    setPines((prev) => prev.filter((p) => p.tempId !== pinSeleccionadoId));
    setPinSeleccionadoId(null);
  }

  async function handleAutocentrarTodos() {
    if (!previewUrl || pines.length === 0 || centrandoPines) return;
    setCentrandoPines(true);
    try {
      const resultados = await autocentrarPinesEnPlano(previewUrl, pines, 4.2);
      let cant = 0;
      setPines((prev) =>
        prev.map((pin, idx) => {
          const r = resultados[idx];
          if (r?.centrado) {
            cant += 1;
            return { ...pin, pos_x: r.pos_x, pos_y: r.pos_y };
          }
          return pin;
        })
      );
      setPasoEscaneo(
        cant > 0
          ? `Auto-centrado listo: ${cant} de ${pines.length} pozos alineados sobre círculos del plano.`
          : 'No se detectaron círculos más cercanos alrededor de los pines actuales.'
      );
      setProgresoEscaneo(100);
    } finally {
      setCentrandoPines(false);
    }
  }

  async function handleAutocentrarSeleccionado() {
    if (!previewUrl || !pinSeleccionado || centrandoPines) return;
    setCentrandoPines(true);
    try {
      const [res] = await autocentrarPinesEnPlano(
        previewUrl,
        [pinSeleccionado],
        4.8
      );
      if (res?.centrado) {
        actualizarPinSeleccionado({ pos_x: res.pos_x, pos_y: res.pos_y });
        setPasoEscaneo(
          `Pozo ${acortarCodigoPilote(pinSeleccionado.codigo)} centrado sobre el círculo del plano.`
        );
      }
    } finally {
      setCentrandoPines(false);
    }
  }

  function nudgePinSeleccionado(dx: number, dy: number) {
    if (!pinSeleccionado) return;
    actualizarPinSeleccionado({
      pos_x: Number(
        Math.max(2, Math.min(98, pinSeleccionado.pos_x + dx)).toFixed(2)
      ),
      pos_y: Number(
        Math.max(2, Math.min(98, pinSeleccionado.pos_y + dy)).toFixed(2)
      ),
    });
  }

  async function handleConfirmarAplicar() {
    if (!tipoArchivo || !archivoNombre || pines.length === 0) return;
    setAplicando(true);
    try {
      await onAplicarPlano(
        {
          nombre: archivoNombre.replace(/\.(pdf|png|jpg|jpeg|webp)$/i, ''),
          version: estadoIA.configurado ? 'Rev. Gemini IA' : 'Rev. IA',
          tipo_fuente: tipoArchivo,
          archivo_url: previewUrl ?? undefined,
          archivo_nombre: archivoNombre,
          aspect_ratio: aspectRatio,
          rotacion_grados: 0,
        },
        pines.map(({ tempId: _discard, ...rest }) => ({
          ...rest,
          codigo: acortarCodigoPilote(rest.codigo),
        }))
      );
      onCerrar();
    } finally {
      setAplicando(false);
    }
  }

  const tieneVistaReal =
    (tipoArchivo === 'imagen' || tipoArchivo === 'pdf_renderizado') &&
    Boolean(previewUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-plano"
      onClick={onCerrar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[94dvh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="titulo-modal-plano"
                  className="text-base sm:text-lg font-extrabold tracking-tight"
                >
                  Subir y escanear plano con IA
                </h2>
                {estadoIA.configurado ? (
                  <span
                    id="badge-gemini-conectada"
                    className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono-tech font-bold bg-emerald-950/90 text-emerald-300 border border-emerald-600/70 px-2 py-0.5 rounded-full whitespace-nowrap"
                  >
                    <Cpu className="w-3 h-3 shrink-0" />
                    Gemini · {estadoIA.modelo}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-full">
                    Modo simulación
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 truncate">
                Obra destino: <strong className="text-white">{obraNombre}</strong>
              </p>
            </div>
          </div>

          <button
            id="btn-cerrar-modal-plano"
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar modal de plano"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F8FAFC] space-y-4">
          {/* Paso 1: Subir imagen o PDF real */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <input
              ref={fileInputRef}
              id="input-archivo-plano"
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => void handleSeleccionarArchivo(e)}
              className="hidden"
            />
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0 border border-slate-200">
                <FileUp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] truncate">
                  {archivoNombre ?? 'Seleccioná tu plano real (PDF de AutoCAD, PNG o JPG)'}
                </p>
                <p className="text-xs text-slate-500">
                  El PDF se renderiza en alta resolución como fondo real del visor conservando su relación de aspecto.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                id="btn-elegir-archivo-plano"
                type="button"
                disabled={renderizandoPdf || escaneando}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-[#0F172A] text-xs font-bold border border-slate-300 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>Cargar PDF / Imagen</span>
              </button>

              {!archivoNombre ? (
                <button
                  id="btn-usar-plano-muestra"
                  type="button"
                  disabled={renderizandoPdf || escaneando}
                  onClick={() => void handleCargarMuestra()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-[#0F172A] text-xs font-bold border border-slate-300 cursor-pointer transition-colors"
                >
                  <span>Usar muestra (EST 01.pdf)</span>
                </button>
              ) : null}

              <button
                id="btn-escanear-ia"
                type="button"
                disabled={escaneando || renderizandoPdf}
                onClick={() => void ejecutarEscaneoIA()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0F172A] text-xs font-extrabold shadow-xs cursor-pointer transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {escaneando ? 'Analizando...' : 'Escanear plano con IA'}
                </span>
              </button>
            </div>
          </div>

          {/* Error IA / PDF */}
          {errorIA ? (
            <div className="bg-red-50 border border-red-300 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-red-900">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Atención al procesar el plano</p>
                <p className="text-red-800">{errorIA}</p>
              </div>
            </div>
          ) : null}

          {/* Barra de progreso / resultado de escaneo */}
          {escaneando || pasoEscaneo ? (
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-bold gap-2">
                <span className="text-[#0F172A] flex items-center gap-1.5">
                  {escaneando ? (
                    <ScanLine className="w-4 h-4 text-[#F59E0B] shrink-0" />
                  ) : errorIA ? (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  {pasoEscaneo}
                </span>
                <span className="font-mono-tech text-slate-600 shrink-0">
                  {progresoEscaneo}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#F59E0B] transition-all duration-300"
                  style={{ width: `${progresoEscaneo}%` }}
                />
              </div>
              {resumenIA ? (
                <p className="text-xs text-slate-600 pt-1 border-t border-slate-100">
                  <strong className="text-[#0F172A]">Lectura IA:</strong>{' '}
                  {resumenIA}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Área de vista previa + ajuste manual de pines */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Lienzo del plano */}
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Plano real y calibración ({pines.length} pozos)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {tieneVistaReal ? (
                    <button
                      id="btn-rotar-modal-90"
                      type="button"
                      disabled={renderizandoPdf || escaneando}
                      onClick={() => void handleRotarPreview90()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Rotar 90°</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={pines.length === 0}
                    onClick={() => setMostrarEtiquetas((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                      !mostrarEtiquetas
                        ? 'bg-[#0F172A] text-[#F59E0B] border-[#0F172A]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>{mostrarEtiquetas ? 'Solo puntos' : 'Etiquetas'}</span>
                  </button>

                  {tieneVistaReal && pines.length > 0 ? (
                    <button
                      id="btn-autocentrar-pines"
                      type="button"
                      disabled={centrandoPines || escaneando || renderizandoPdf}
                      onClick={() => void handleAutocentrarTodos()}
                      title="Centrar automáticamente todos los pines sobre el centro exacto de cada círculo del plano"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-emerald-500 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 cursor-pointer disabled:opacity-40 transition-colors"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>
                        {centrandoPines ? 'Centrando...' : 'Centrar pozos'}
                      </span>
                    </button>
                  ) : null}

                  <button
                    id="btn-agregar-pin-manual-modal"
                    type="button"
                    disabled={!archivoNombre || escaneando || renderizandoPdf}
                    onClick={() => setModoManual((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                      modoManual
                        ? 'bg-[#F59E0B] text-[#0F172A] border-amber-600'
                        : 'bg-slate-50 text-[#0F172A] border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {modoManual ? 'Clic en el plano...' : 'Agregar pin'}
                    </span>
                  </button>

                  {archivoNombre ? (
                    <div className="inline-flex items-center bg-white rounded-lg border border-slate-300 overflow-hidden">
                      <button
                        type="button"
                        aria-label="Alejar previsualización"
                        onClick={() =>
                          setModalView((p) => {
                            const next = Math.max(0.9, Number((p.zoom - 0.35).toFixed(2)));
                            return next <= 1
                              ? { zoom: next, x: 0, y: 0 }
                              : { zoom: next, x: p.x * (next / p.zoom), y: p.y * (next / p.zoom) };
                          })
                        }
                        className="p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-tech text-[11px] font-bold text-[#0F172A] px-1.5 border-x border-slate-200 select-none">
                        {Math.round(modalView.zoom * 100)}%
                      </span>
                      <button
                        type="button"
                        aria-label="Acercar previsualización"
                        onClick={() =>
                          setModalView((p) => {
                            const next = Math.min(4.5, Number((p.zoom + 0.35).toFixed(2)));
                            return {
                              zoom: next,
                              x: p.x * (next / p.zoom),
                              y: p.y * (next / p.zoom),
                            };
                          })
                        }
                        className="p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Ajustar previsualización"
                        onClick={() => setModalView({ zoom: 1, x: 0, y: 0 })}
                        className="p-1.5 text-slate-700 hover:bg-slate-100 border-l border-slate-200 cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              {renderizandoPdf ? (
                <div className="w-full min-h-[280px] rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2.5 p-6 text-center">
                  <Loader2 className="w-7 h-7 text-[#F59E0B] animate-spin" />
                  <p className="text-sm font-bold text-[#0F172A]">
                    Renderizando plano real en alta resolución...
                  </p>
                  <p className="text-xs text-slate-500">
                    Procesando {archivoNombre}
                  </p>
                </div>
              ) : archivoNombre ? (
                <div
                  ref={modalStageRef}
                  onPointerDown={(e) => {
                    if (modoManual) return;
                    if ((e.target as HTMLElement).closest('button[data-modal-pin="true"]')) {
                      return;
                    }
                    e.currentTarget.setPointerCapture(e.pointerId);
                    modalPointersRef.current.set(e.pointerId, {
                      x: e.clientX,
                      y: e.clientY,
                    });
                    if (modalPointersRef.current.size === 2) {
                      modalDragRef.current = null;
                      const pts = Array.from(modalPointersRef.current.values());
                      modalPinchRef.current = {
                        startDist: Math.max(
                          10,
                          Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
                        ),
                        startZoom: modalViewRef.current.zoom,
                        startPanX: modalViewRef.current.x,
                        startPanY: modalViewRef.current.y,
                        startMidX: (pts[0].x + pts[1].x) / 2,
                        startMidY: (pts[0].y + pts[1].y) / 2,
                      };
                      setArrastrandoModal(true);
                    } else if (modalPointersRef.current.size === 1) {
                      modalPinchRef.current = null;
                      modalDragRef.current = {
                        pointerId: e.pointerId,
                        startX: e.clientX,
                        startY: e.clientY,
                        panX: modalViewRef.current.x,
                        panY: modalViewRef.current.y,
                      };
                      setArrastrandoModal(true);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!modalPointersRef.current.has(e.pointerId)) return;
                    modalPointersRef.current.set(e.pointerId, {
                      x: e.clientX,
                      y: e.clientY,
                    });
                    if (
                      modalPointersRef.current.size === 2 &&
                      modalPinchRef.current &&
                      modalStageRef.current
                    ) {
                      const pts = Array.from(modalPointersRef.current.values());
                      const dist = Math.hypot(
                        pts[1].x - pts[0].x,
                        pts[1].y - pts[0].y
                      );
                      const midX = (pts[0].x + pts[1].x) / 2;
                      const midY = (pts[0].y + pts[1].y) / 2;
                      const pinch = modalPinchRef.current;
                      const rect = modalStageRef.current.getBoundingClientRect();
                      const startCx = pinch.startMidX - (rect.left + rect.width / 2);
                      const startCy = pinch.startMidY - (rect.top + rect.height / 2);
                      const currCx = midX - (rect.left + rect.width / 2);
                      const currCy = midY - (rect.top + rect.height / 2);
                      const nextZoom = Math.min(
                        4.5,
                        Math.max(
                          0.9,
                          Number(
                            (pinch.startZoom * (dist / pinch.startDist)).toFixed(3)
                          )
                        )
                      );
                      const bx = (startCx - pinch.startPanX) / pinch.startZoom;
                      const by = (startCy - pinch.startPanY) / pinch.startZoom;
                      setModalView({
                        zoom: nextZoom,
                        x: currCx - bx * nextZoom,
                        y: currCy - by * nextZoom,
                      });
                      return;
                    }
                    const drag = modalDragRef.current;
                    if (drag && drag.pointerId === e.pointerId) {
                      setModalView((p) => ({
                        ...p,
                        x: drag.panX + (e.clientX - drag.startX),
                        y: drag.panY + (e.clientY - drag.startY),
                      }));
                    }
                  }}
                  onPointerUp={(e) => {
                    modalPointersRef.current.delete(e.pointerId);
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    if (modalPointersRef.current.size < 2) {
                      modalPinchRef.current = null;
                    }
                    if (modalPointersRef.current.size === 0) {
                      modalDragRef.current = null;
                      setArrastrandoModal(false);
                    }
                  }}
                  onPointerCancel={(e) => {
                    modalPointersRef.current.delete(e.pointerId);
                    modalPinchRef.current = null;
                    modalDragRef.current = null;
                    setArrastrandoModal(false);
                  }}
                  className={`flex justify-center items-center bg-slate-100/80 p-2 rounded-xl border border-slate-200 overflow-hidden touch-none overscroll-contain select-none ${
                    modoManual
                      ? 'cursor-crosshair'
                      : arrastrandoModal
                        ? 'cursor-grabbing'
                        : 'cursor-grab'
                  }`}
                >
                  <div
                    className="w-full flex justify-center origin-center will-change-transform"
                    style={{
                      transform: `translate3d(${modalView.x}px, ${modalView.y}px, 0) scale(${modalView.zoom})`,
                      transition: arrastrandoModal ? 'none' : 'transform 100ms ease-out',
                    }}
                  >
                    <div
                      ref={canvasRef}
                      onClick={handleClickCanvas}
                      style={{
                        aspectRatio: String(aspectRatio),
                        width: `min(100%, calc(56vh * ${aspectRatio}))`,
                      }}
                      className={`relative rounded-lg overflow-hidden border border-slate-300 bg-white ${
                        modoManual ? 'cursor-crosshair ring-2 ring-[#F59E0B]' : ''
                      }`}
                    >
                      {tieneVistaReal && previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={`Plano real ${archivoNombre}`}
                          draggable={false}
                          className="w-full h-full object-contain bg-white select-none pointer-events-none"
                        />
                      ) : (
                        <SvgPdfSimulado nombreArchivo={archivoNombre} />
                      )}

                      {/* Haz de escaneo IA animado */}
                      {escaneando ? (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 h-1 bg-[#F59E0B] shadow-[0_0_24px_6px_rgba(245,158,11,0.75)] animate-scan-beam pointer-events-none z-20"
                        />
                      ) : null}

                      {/* Marcadores compactos translúcidos arrastrables sobre el plano */}
                      {pines.map((pin) => {
                        const activo = pin.tempId === pinSeleccionadoId;
                        const codigoCorto = acortarCodigoPilote(pin.codigo);
                        const modalPinScale =
                          modalView.zoom > 1
                            ? Number((1 / Math.pow(modalView.zoom, 0.48)).toFixed(3))
                            : 1;
                        return (
                          <button
                            key={pin.tempId}
                            type="button"
                            data-modal-pin="true"
                            onPointerDown={(e) => {
                              if (modoManual) return;
                              e.stopPropagation();
                              setPinSeleccionadoId(pin.tempId);
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }}
                            onPointerMove={(e) => {
                              if (
                                !e.currentTarget.hasPointerCapture(e.pointerId) ||
                                !canvasRef.current
                              ) {
                                return;
                              }
                              const rect =
                                canvasRef.current.getBoundingClientRect();
                              const nx = Math.max(
                                2,
                                Math.min(
                                  98,
                                  ((e.clientX - rect.left) / rect.width) * 100
                                )
                              );
                              const ny = Math.max(
                                2,
                                Math.min(
                                  98,
                                  ((e.clientY - rect.top) / rect.height) * 100
                                )
                              );
                              setPines((prev) =>
                                prev.map((item) =>
                                  item.tempId === pin.tempId
                                    ? {
                                        ...item,
                                        pos_x: Number(nx.toFixed(2)),
                                        pos_y: Number(ny.toFixed(2)),
                                      }
                                    : item
                                )
                              );
                            }}
                            onPointerUp={(e) => {
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPinSeleccionadoId(pin.tempId);
                            }}
                            style={{
                              left: `${pin.pos_x}%`,
                              top: `${pin.pos_y}%`,
                              transform: `translate(-50%, -50%) scale(${modalPinScale})`,
                            }}
                            title={`Arrastrá ${codigoCorto} para ajustar su posición exacta`}
                            className={`group absolute w-7 h-7 flex items-center justify-center rounded-full bg-transparent touch-none cursor-grab active:cursor-grabbing ${
                              activo ? 'z-30' : 'z-10 hover:z-20'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-transform ${
                                activo
                                  ? 'border-[#0F172A] bg-amber-400/45 scale-125 ring-2 ring-[#F59E0B]'
                                  : 'border-amber-600 bg-amber-400/22 group-hover:scale-120'
                              }`}
                            >
                              <span className="w-[2.5px] h-[2.5px] rounded-full bg-[#0F172A]" />
                            </span>
                            {mostrarEtiquetas || activo ? (
                              <span
                                className={`pointer-events-none absolute top-[calc(50%+9px)] left-1/2 -translate-x-1/2 font-mono-tech text-[9px] leading-none font-bold px-1 py-[1px] rounded-[3px] whitespace-nowrap border shadow-xs ${
                                  activo
                                    ? 'bg-[#0F172A] text-[#F59E0B] border-[#0F172A]'
                                    : 'bg-white/90 text-[#0F172A] border-slate-300/80'
                                }`}
                              >
                                {codigoCorto}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[260px] rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0F172A] bg-slate-50 hover:bg-slate-100/70 flex flex-col items-center justify-center gap-2 p-6 text-center transition-colors cursor-pointer"
                >
                  <Upload className="w-8 h-8 text-slate-400" />
                  <p className="text-sm font-bold text-[#0F172A]">
                    Seleccioná tu plano real (ej. EST 01.pdf, PNG o JPG)
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm">
                    Se renderiza el dibujo técnico real en el visor y podés rotarlo 90° antes o después de escanearlo con Gemini Vision.
                  </p>
                </button>
              )}
            </div>

            {/* Inspector / ajuste del pin seleccionado */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-4">
              {pinSeleccionado ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#F59E0B]" />
                      Ajustar pozo {acortarCodigoPilote(pinSeleccionado.codigo)}
                    </span>
                    <button
                      type="button"
                      onClick={eliminarPinSeleccionado}
                      className="text-xs font-bold text-red-600 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Código corto
                      </label>
                      <input
                        type="text"
                        value={pinSeleccionado.codigo}
                        onChange={(e) =>
                          actualizarPinSeleccionado({
                            codigo: e.target.value.toUpperCase().slice(0, 6),
                          })
                        }
                        className="w-full font-mono-tech font-bold text-sm px-2.5 py-1.5 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Diámetro (m)
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        value={pinSeleccionado.diametro_proyecto_m}
                        onChange={(e) =>
                          actualizarPinSeleccionado({
                            diametro_proyecto_m:
                              Number.parseFloat(e.target.value) || 0.4,
                          })
                        }
                        className="w-full font-mono-tech font-bold text-sm px-2.5 py-1.5 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Prof. teórica (m)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={pinSeleccionado.profundidad_teorica_m}
                        onChange={(e) =>
                          actualizarPinSeleccionado({
                            profundidad_teorica_m:
                              Number.parseFloat(e.target.value) || 8.0,
                          })
                        }
                        className="w-full font-mono-tech font-bold text-sm px-2.5 py-1.5 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Campana
                      </label>
                      <select
                        value={pinSeleccionado.tiene_campana ? 'si' : 'no'}
                        onChange={(e) => {
                          const tiene = e.target.value === 'si';
                          actualizarPinSeleccionado({
                            tiene_campana: tiene,
                            diametro_campana_proyecto_m: tiene ? 1.0 : null,
                          });
                        }}
                        className="w-full text-xs font-bold px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="no">Sin campana</option>
                        <option value="si">Con campana</option>
                      </select>
                    </div>
                  </div>

                  {/* Ajuste fino de coordenadas X / Y en porcentaje */}
                  <div className="pt-2 border-t border-slate-200 space-y-2.5">
                    {tieneVistaReal ? (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          id="btn-centrar-un-pozo"
                          type="button"
                          disabled={centrandoPines}
                          onClick={() => void handleAutocentrarSeleccionado()}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer transition-colors"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>Centrar este pozo</span>
                        </button>

                        <div className="inline-flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                          <button
                            type="button"
                            aria-label="Mover a la izquierda"
                            onClick={() => nudgePinSeleccionado(-0.2, 0)}
                            className="p-1.5 rounded hover:bg-white text-slate-700 cursor-pointer"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Mover arriba"
                            onClick={() => nudgePinSeleccionado(0, -0.2)}
                            className="p-1.5 rounded hover:bg-white text-slate-700 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Mover abajo"
                            onClick={() => nudgePinSeleccionado(0, 0.2)}
                            className="p-1.5 rounded hover:bg-white text-slate-700 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Mover a la derecha"
                            onClick={() => nudgePinSeleccionado(0.2, 0)}
                            className="p-1.5 rounded hover:bg-white text-slate-700 cursor-pointer"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>Posición X (%)</span>
                      <span className="font-mono-tech text-[#0F172A]">
                        {pinSeleccionado.pos_x.toFixed(2)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={98}
                      step={0.1}
                      value={pinSeleccionado.pos_x}
                      onChange={(e) =>
                        actualizarPinSeleccionado({
                          pos_x: Number.parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-[#F59E0B]"
                    />

                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>Posición Y (%)</span>
                      <span className="font-mono-tech text-[#0F172A]">
                        {pinSeleccionado.pos_y.toFixed(2)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={98}
                      step={0.1}
                      value={pinSeleccionado.pos_y}
                      onChange={(e) =>
                        actualizarPinSeleccionado({
                          pos_y: Number.parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-[#F59E0B]"
                    />
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-xs text-slate-500 space-y-2">
                  <MapPin className="w-6 h-6 mx-auto text-slate-400" />
                  <p className="font-semibold text-slate-700">
                    Ningún pozo seleccionado
                  </p>
                  <p>
                    Subí tu plano PDF o imagen, rotalo 90° si hace falta, y tocá &ldquo;Escanear plano con IA&rdquo; o agregá pines manualmente.
                  </p>
                </div>
              )}

              <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                El plano real mantiene su relación de aspecto original y las coordenadas (<code className="font-mono-tech">pos_x</code>, <code className="font-mono-tech">pos_y</code>) quedan calibradas sobre cada pozo.
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onCerrar}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs sm:text-sm font-bold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            id="btn-aplicar-plano-obra"
            type="button"
            disabled={pines.length === 0 || aplicando}
            onClick={() => void handleConfirmarAplicar()}
            className="px-5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 disabled:opacity-45 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer transition-colors"
          >
            {aplicando
              ? 'Aplicando plano...'
              : `Aplicar plano (${pines.length} pozos)`}
          </button>
        </div>
      </div>
    </div>
  );
}
