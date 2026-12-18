import { RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlueprintScanModal } from './components/BlueprintScanModal';
import { BlueprintViewer } from './components/BlueprintViewer';
import { Header } from './components/Header';
import { NuevoPinModal } from './components/NuevoPinModal';
import { OfficeDashboard } from './components/OfficeDashboard';
import { PiloteSheet } from './components/PiloteSheet';
import { Toast, type ToastData } from './components/Toast';
import {
  actualizarCoordenadasPilotes,
  actualizarRotacionPlano,
  aplicarNuevoPlanoConPilotes,
  crearPiloteManual,
  fetchObras,
  fetchPilotesConRegistro,
  fetchPlanoActivo,
  reiniciarDatosDemo,
  upsertRegistroObra,
} from './services/pilotesService';
import type {
  ModoVista,
  NuevoPiloteInput,
  Obra,
  PiloteConRegistro,
  Plano,
  RegistroObraInput,
  RotacionPlano,
} from './types/database';
import { ESTADO_CONFIG } from './utils/formatters';

export default function App() {
  const [obras, setObras] = useState<Obra[]>([]);
  const [obraActivaId, setObraActivaId] = useState<string>('');
  const [planoActivo, setPlanoActivo] = useState<Plano | null>(null);
  const [pilotes, setPilotes] = useState<PiloteConRegistro[]>([]);
  const [cargando, setCargando] = useState(true);

  const [modoVista, setModoVista] = useState<ModoVista>('obra');
  const [piloteSeleccionadoId, setPiloteSeleccionadoId] = useState<string | null>(
    null
  );
  const [modalPlanoAbierto, setModalPlanoAbierto] = useState(false);
  const [coordenadaNuevoPin, setCoordenadaNuevoPin] = useState<{
    posX: number;
    posY: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastData | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const mostrarToast = useCallback((titulo: string, subtitulo?: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), titulo, subtitulo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  const cargarDatosObra = useCallback(async (obraId: string) => {
    const [plano, listaPilotes] = await Promise.all([
      fetchPlanoActivo(obraId),
      fetchPilotesConRegistro(obraId),
    ]);
    setPlanoActivo(plano);
    setPilotes(listaPilotes);
  }, []);

  useEffect(() => {
    let montado = true;
    async function inicializar() {
      setCargando(true);
      const listaObras = await fetchObras();
      if (!montado) return;
      setObras(listaObras);
      if (listaObras.length > 0) {
        const primeraId = listaObras[0].id;
        setObraActivaId(primeraId);
        await cargarDatosObra(primeraId);
      }
      if (montado) setCargando(false);
    }
    void inicializar();
    return () => {
      montado = false;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [cargarDatosObra]);

  const obraActiva = useMemo(
    () => obras.find((o) => o.id === obraActivaId) ?? obras[0] ?? null,
    [obras, obraActivaId]
  );

  const piloteSeleccionado = useMemo(
    () => pilotes.find((p) => p.id === piloteSeleccionadoId) ?? null,
    [pilotes, piloteSeleccionadoId]
  );

  const { terminados, observados } = useMemo(() => {
    let term = 0;
    let obs = 0;
    for (const p of pilotes) {
      if (p.registro.estado === 'terminado') term += 1;
      if (p.registro.estado === 'observado') obs += 1;
    }
    return { terminados: term, observados: obs };
  }, [pilotes]);

  async function handleCambiarObra(nuevaObraId: string) {
    setPiloteSeleccionadoId(null);
    setObraActivaId(nuevaObraId);
    await cargarDatosObra(nuevaObraId);
  }

  async function handleGuardarRegistro(
    piloteId: string,
    datos: RegistroObraInput
  ) {
    if (!obraActiva) return;
    const registroActualizado = await upsertRegistroObra(
      obraActiva.id,
      piloteId,
      datos
    );
    const pilote = pilotes.find((p) => p.id === piloteId);

    setPilotes((prev) =>
      prev.map((p) =>
        p.id === piloteId ? { ...p, registro: registroActualizado } : p
      )
    );
    setPiloteSeleccionadoId(null);

    mostrarToast(
      `Pilote ${pilote?.codigo ?? ''} guardado y enviado a oficina`,
      `Estado: ${ESTADO_CONFIG[datos.estado].label}${
        datos.operario ? ` · Operario: ${datos.operario}` : ''
      }`
    );
  }

  async function handleCrearPinManual(input: NuevoPiloteInput) {
    if (!obraActiva || !planoActivo) return;
    const nuevo = await crearPiloteManual(obraActiva.id, planoActivo.id, input);
    setPilotes((prev) => [...prev, nuevo]);
    mostrarToast(
      `Pilote ${nuevo.codigo} agregado al plano`,
      `Ø ${nuevo.diametro_proyecto_m.toFixed(2)} m · Prof. ${nuevo.profundidad_teorica_m.toFixed(2)} m`
    );
  }

  async function handleAplicarNuevoPlano(
    planoNuevo: Omit<Plano, 'id' | 'obra_id' | 'actualizado_en'>,
    pilotesDetectados: NuevoPiloteInput[]
  ) {
    if (!obraActiva) return;
    const resultado = await aplicarNuevoPlanoConPilotes(
      obraActiva.id,
      planoNuevo,
      pilotesDetectados
    );
    setPlanoActivo(resultado.plano);
    setPilotes(resultado.pilotes);
    setPiloteSeleccionadoId(null);
    setModoVista('obra');
    mostrarToast(
      'Nuevo plano aplicado correctamente',
      `${resultado.pilotes.length} pozos calibrados en ${obraActiva.nombre}`
    );
  }

  async function handleRotarPlano(nuevaRotacion: RotacionPlano) {
    if (!planoActivo) return;
    setPlanoActivo((prev) =>
      prev ? { ...prev, rotacion_grados: nuevaRotacion } : prev
    );
    await actualizarRotacionPlano(planoActivo.id, nuevaRotacion);
  }

  function handleActualizarCoordenadas(
    actualizaciones: Array<{ id: string; pos_x: number; pos_y: number }>,
    mensajeToast?: string
  ) {
    if (actualizaciones.length === 0) return;
    const mapa = new Map(actualizaciones.map((u) => [u.id, u]));
    setPilotes((prev) =>
      prev.map((p) => {
        const upd = mapa.get(p.id);
        return upd ? { ...p, pos_x: upd.pos_x, pos_y: upd.pos_y } : p;
      })
    );
    void actualizarCoordenadasPilotes(actualizaciones);
    if (mensajeToast) {
      mostrarToast('Calibración actualizada', mensajeToast);
    }
  }

  async function handleReiniciarDemo() {
    await reiniciarDatosDemo();
    const listaObras = await fetchObras();
    setObras(listaObras);
    const idActual = obraActivaId || listaObras[0]?.id;
    if (idActual) {
      setObraActivaId(idActual);
      await cargarDatosObra(idActual);
    }
    setPiloteSeleccionadoId(null);
    mostrarToast(
      'Datos de demostración restaurados',
      'Se restablecieron los 24 pilotes de ejemplo en ambas obras.'
    );
  }

  if (cargando || !obraActiva || !planoActivo) {
    return (
      <div className="min-h-dvh bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-5 shadow-sm text-center">
          <p className="text-sm font-bold text-[#0F172A]">
            Cargando plano de obra...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <Header
        obras={obras}
        obraActiva={obraActiva}
        onCambiarObra={handleCambiarObra}
        modoVista={modoVista}
        onCambiarVista={setModoVista}
        terminados={terminados}
        totalPilotes={pilotes.length}
        observados={observados}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 py-4 sm:py-5">
        {modoVista === 'obra' ? (
          <BlueprintViewer
            key={planoActivo.id}
            plano={planoActivo}
            pilotes={pilotes}
            piloteSeleccionadoId={piloteSeleccionadoId}
            onSeleccionarPilote={(p) => setPiloteSeleccionadoId(p.id)}
            onAgregarPinEnCoordenada={(posX, posY) =>
              setCoordenadaNuevoPin({ posX, posY })
            }
            onRotarPlano={handleRotarPlano}
            onActualizarCoordenadas={handleActualizarCoordenadas}
          />
        ) : (
          <OfficeDashboard
            obra={obraActiva}
            plano={planoActivo}
            pilotes={pilotes}
            onAbrirDetallePilote={(p) => setPiloteSeleccionadoId(p.id)}
            onAbrirModalPlano={() => setModalPlanoAbierto(true)}
            onExportadoCsv={(nombreArchivo, cantidad) =>
              mostrarToast(
                'Parte Diario exportado en CSV',
                `${nombreArchivo} (${cantidad} registros)`
              )
            }
          />
        )}
      </main>

      {/* Pie discreto con acción para restaurar datos de demo */}
      <footer className="mt-auto border-t border-slate-200 bg-white/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            PILOTAR · Seguimiento de fundaciones en tiempo real (arquitectura lista para Supabase)
          </span>
          <button
            id="btn-restaurar-demo"
            type="button"
            onClick={handleReiniciarDemo}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-[#0F172A] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar datos demo</span>
          </button>
        </div>
      </footer>

      {/* Panel de carga de medidas (Bottom Sheet en móvil / Modal lateral en escritorio) */}
      <PiloteSheet
        key={
          piloteSeleccionado
            ? `${piloteSeleccionado.id}-${piloteSeleccionado.registro.actualizado_en ?? 'nuevo'}`
            : 'cerrado'
        }
        pilote={piloteSeleccionado}
        onCerrar={() => setPiloteSeleccionadoId(null)}
        onGuardar={handleGuardarRegistro}
      />

      {/* Modal de subida y escaneo con IA */}
      <BlueprintScanModal
        abierto={modalPlanoAbierto}
        obraNombre={obraActiva.nombre}
        onCerrar={() => setModalPlanoAbierto(false)}
        onAplicarPlano={handleAplicarNuevoPlano}
      />

      {/* Modal para agregar pin manual desde el visor */}
      <NuevoPinModal
        key={
          coordenadaNuevoPin
            ? `${coordenadaNuevoPin.posX}-${coordenadaNuevoPin.posY}`
            : 'closed'
        }
        coordenada={coordenadaNuevoPin}
        sugerenciaCodigo={`P${pilotes.length + 1}`}
        onCerrar={() => setCoordenadaNuevoPin(null)}
        onCrear={handleCrearPinManual}
      />

      {/* Notificación de confirmación */}
      <Toast toast={toast} onCerrar={() => setToast(null)} />
    </div>
  );
}
