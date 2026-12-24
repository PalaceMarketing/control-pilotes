import {
  Building2,
  FolderPlus,
  Lock,
  RefreshCw,
  RotateCcw,
  ScanLine,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccesoOficinaGate } from './components/AccesoOficinaGate';
import { BlueprintScanModal } from './components/BlueprintScanModal';
import { BlueprintViewer } from './components/BlueprintViewer';
import {
  GestionObrasModal,
  type TabGestionObras,
} from './components/GestionObrasModal';
import { Header } from './components/Header';
import { NuevoPinModal } from './components/NuevoPinModal';
import { OfficeDashboard } from './components/OfficeDashboard';
import { PiloteSheet } from './components/PiloteSheet';
import { SelectorOperarioModal } from './components/SelectorOperarioModal';
import { Toast, type ToastData } from './components/Toast';
import { OPERARIOS_OBRA } from './data/mockData';
import {
  actualizarCoordenadasPilotes,
  actualizarRotacionPlano,
  aplicarNuevoPlanoConPilotes,
  archivarObra,
  crearNuevaObra,
  crearPiloteManual,
  eliminarObraDefinitivamente,
  extraerDatosObraDesdeSnapshot,
  reactivarObra,
  reiniciarDatosDemo,
  sincronizarEstadoRemoto,
  upsertRegistroObra,
} from './services/pilotesService';
import type {
  DatabaseSnapshot,
  ModoVista,
  NuevaObraInput,
  NuevoPiloteInput,
  OperarioNombre,
  Plano,
  RegistroObraInput,
  RotacionPlano,
} from './types/database';
import { API_BASE_URL } from './utils/apiBase';
import { ESTADO_CONFIG } from './utils/formatters';

const SESSION_OPERARIO_KEY = 'pilotar_operario_activo_v1';
const SESSION_OFICINA_KEY = 'pilotar_oficina_auth_v1';
const POLL_INTERVAL_MS = 6000;

function leerOperarioSesion(): OperarioNombre | null {
  try {
    const val = window.sessionStorage.getItem(SESSION_OPERARIO_KEY);
    if (val && (OPERARIOS_OBRA as readonly string[]).includes(val)) {
      return val as OperarioNombre;
    }
  } catch {
    // ignorar si sessionStorage no está disponible
  }
  return null;
}

function leerAuthOficinaSesion(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_OFICINA_KEY) === 'ok';
  } catch {
    return false;
  }
}

function esRutaOficina(pathname: string): boolean {
  return pathname.toLowerCase().startsWith('/oficina');
}

export default function App() {
  const [esPortalOficina, setEsPortalOficina] = useState<boolean>(() =>
    esRutaOficina(window.location.pathname)
  );
  const [oficinaAutorizada, setOficinaAutorizada] = useState<boolean>(() =>
    leerAuthOficinaSesion()
  );

  const [operarioActivo, setOperarioActivo] = useState<OperarioNombre | null>(
    () => leerOperarioSesion()
  );
  const [modalOperarioAbierto, setModalOperarioAbierto] = useState<boolean>(
    () => !esRutaOficina(window.location.pathname) && !leerOperarioSesion()
  );

  const [snapshot, setSnapshot] = useState<DatabaseSnapshot | null>(null);
  const [enNube, setEnNube] = useState<boolean>(true);
  const [sincronizando, setSincronizando] = useState<boolean>(false);
  const [cargando, setCargando] = useState<boolean>(true);

  const [obraActivaId, setObraActivaId] = useState<string>('');
  const [modoVistaOficina, setModoVistaOficina] = useState<ModoVista>('oficina');

  const [piloteSeleccionadoId, setPiloteSeleccionadoId] = useState<
    string | null
  >(null);
  const [modalPlanoAbierto, setModalPlanoAbierto] = useState(false);
  const [modalGestionObras, setModalGestionObras] = useState<{
    abierto: boolean;
    tab: TabGestionObras;
  }>({ abierto: false, tab: 'activas' });
  const [coordenadaNuevoPin, setCoordenadaNuevoPin] = useState<{
    posX: number;
    posY: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastData | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastUpdatedAtRef = useRef<string | undefined>(undefined);

  const mostrarToast = useCallback((titulo: string, subtitulo?: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), titulo, subtitulo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  const navegarA = useCallback((ruta: '/' | '/oficina') => {
    if (window.location.pathname !== ruta) {
      window.history.pushState({}, '', ruta);
    }
    const vaOficina = esRutaOficina(ruta);
    setEsPortalOficina(vaOficina);
    if (!vaOficina && !leerOperarioSesion()) {
      setModalOperarioAbierto(true);
    }
  }, []);

  // Escuchar navegación atrás/adelante del navegador
  useEffect(() => {
    function onPopState() {
      const vaOficina = esRutaOficina(window.location.pathname);
      setEsPortalOficina(vaOficina);
      if (!vaOficina && !leerOperarioSesion()) {
        setModalOperarioAbierto(true);
      }
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const aplicarSnapshot = useCallback(
    (nuevo: DatabaseSnapshot, nube: boolean) => {
      lastUpdatedAtRef.current = nuevo.updated_at;
      setSnapshot(nuevo);
      setEnNube(nube);
    },
    []
  );

  const refrescarDesdeServidor = useCallback(
    async (mostrarIndicador = false) => {
      if (mostrarIndicador) setSincronizando(true);
      try {
        const { snapshot: remoto, enNube: okNube } =
          await sincronizarEstadoRemoto();
        setEnNube(okNube);
        if (
          !lastUpdatedAtRef.current ||
          !remoto.updated_at ||
          remoto.updated_at !== lastUpdatedAtRef.current
        ) {
          aplicarSnapshot(remoto, okNube);
        }
      } finally {
        if (mostrarIndicador) setSincronizando(false);
      }
    },
    [aplicarSnapshot]
  );

  // Carga inicial desde la nube
  useEffect(() => {
    let montado = true;
    async function init() {
      setCargando(true);
      const { snapshot: inicial, enNube: okNube } =
        await sincronizarEstadoRemoto();
      if (!montado) return;
      aplicarSnapshot(inicial, okNube);
      setCargando(false);
    }
    void init();
    return () => {
      montado = false;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [aplicarSnapshot]);

  // Sincronización automática en tiempo real cada 6s y al volver a la pestaña
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refrescarDesdeServidor(false);
      }
    }, POLL_INTERVAL_MS);

    function onFocusOrVisible() {
      if (document.visibilityState === 'visible') {
        void refrescarDesdeServidor(false);
      }
    }

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [refrescarDesdeServidor]);

  // Obras visibles según rol: Obra solo ve activas; Oficina ve activas + archivadas
  const obrasVisibles = useMemo(() => {
    if (!snapshot) return [];
    if (esPortalOficina) return snapshot.obras;
    return snapshot.obras.filter((o) => o.activa);
  }, [snapshot, esPortalOficina]);

  const cantidadArchivadas = useMemo(
    () => (snapshot ? snapshot.obras.filter((o) => !o.activa).length : 0),
    [snapshot]
  );

  const obraActiva = useMemo(() => {
    if (obrasVisibles.length === 0) return null;
    const encontrada = obrasVisibles.find((o) => o.id === obraActivaId);
    if (encontrada) return encontrada;
    return obrasVisibles.find((o) => o.activa) ?? obrasVisibles[0];
  }, [obrasVisibles, obraActivaId]);

  const { plano: planoActivo, pilotes } = useMemo(() => {
    if (!snapshot || !obraActiva) {
      return { plano: null, pilotes: [] };
    }
    return extraerDatosObraDesdeSnapshot(snapshot, obraActiva.id);
  }, [snapshot, obraActiva]);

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

  // Acciones de sesión Operario / Oficina
  function handleSeleccionarOperario(nombre: OperarioNombre) {
    setOperarioActivo(nombre);
    setModalOperarioAbierto(false);
    try {
      window.sessionStorage.setItem(SESSION_OPERARIO_KEY, nombre);
    } catch {
      // ignorar
    }
    mostrarToast(
      `Operario activo: ${nombre}`,
      'Todas las cargas en el plano quedarán a tu nombre.'
    );
  }

  function handleDesbloquearOficina() {
    setOficinaAutorizada(true);
    try {
      window.sessionStorage.setItem(SESSION_OFICINA_KEY, 'ok');
    } catch {
      // ignorar
    }
  }

  function handleSalirOficina() {
    setOficinaAutorizada(false);
    try {
      window.sessionStorage.removeItem(SESSION_OFICINA_KEY);
    } catch {
      // ignorar
    }
  }

  async function handleCopiarLinkObra() {
    const linkObra = API_BASE_URL
      ? `${API_BASE_URL}/`
      : `${window.location.origin}/`;
    try {
      await navigator.clipboard.writeText(linkObra);
      mostrarToast(
        'Link de obra copiado',
        `${linkObra} — listo para enviar a los operarios`
      );
    } catch {
      mostrarToast('Link para operarios', linkObra);
    }
  }

  function handleCambiarObra(nuevaObraId: string) {
    setPiloteSeleccionadoId(null);
    setObraActivaId(nuevaObraId);
  }

  async function handleGuardarRegistro(
    piloteId: string,
    datos: RegistroObraInput
  ) {
    if (!obraActiva) return;
    const { snapshot: actualizado } = await upsertRegistroObra(
      obraActiva.id,
      piloteId,
      datos
    );
    const pilote = pilotes.find((p) => p.id === piloteId);
    aplicarSnapshot(actualizado, true);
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
    const { snapshot: actualizado, pilote: nuevo } = await crearPiloteManual(
      obraActiva.id,
      planoActivo.id,
      input
    );
    aplicarSnapshot(actualizado, true);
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
    const { snapshot: actualizado, pilotes: nuevos } =
      await aplicarNuevoPlanoConPilotes(
        obraActiva.id,
        planoNuevo,
        pilotesDetectados
      );
    aplicarSnapshot(actualizado, true);
    setPiloteSeleccionadoId(null);
    setModoVistaOficina('obra');
    mostrarToast(
      'Nuevo plano publicado en la nube',
      `${nuevos.length} pozos ya visibles en ${obraActiva.nombre} (PC y celular)`
    );
  }

  async function handleRotarPlano(nuevaRotacion: RotacionPlano) {
    if (!planoActivo) return;
    const { snapshot: actualizado } = await actualizarRotacionPlano(
      planoActivo.id,
      nuevaRotacion
    );
    aplicarSnapshot(actualizado, true);
  }

  async function handleActualizarCoordenadas(
    actualizaciones: Array<{ id: string; pos_x: number; pos_y: number }>,
    mensajeToast?: string
  ) {
    if (actualizaciones.length === 0) return;
    const { snapshot: actualizado } =
      await actualizarCoordenadasPilotes(actualizaciones);
    aplicarSnapshot(actualizado, true);
    if (mensajeToast) {
      mostrarToast('Calibración guardada en la nube', mensajeToast);
    }
  }

  async function handleCrearObra(
    input: NuevaObraInput,
    abrirSubidaPlano: boolean
  ) {
    const { snapshot: actualizado, obra: nueva } = await crearNuevaObra(input);
    aplicarSnapshot(actualizado, true);
    setObraActivaId(nueva.id);
    setPiloteSeleccionadoId(null);
    setModoVistaOficina('oficina');
    mostrarToast(
      `Obra "${nueva.nombre}" creada`,
      abrirSubidaPlano
        ? 'Ahora podés subir el plano PDF o imagen.'
        : 'Ya aparece disponible para el equipo.'
    );
    if (abrirSubidaPlano) {
      setModalPlanoAbierto(true);
    }
  }

  async function handleArchivarObra(obraId: string) {
    const nombreObra =
      snapshot?.obras.find((o) => o.id === obraId)?.nombre ?? 'Obra';
    const { snapshot: actualizado } = await archivarObra(obraId);
    aplicarSnapshot(actualizado, true);
    mostrarToast(
      `"${nombreObra}" archivada`,
      'Se ocultó del celular de obra pero sigue disponible en Archivadas.'
    );
  }

  async function handleReactivarObra(obraId: string) {
    const nombreObra =
      snapshot?.obras.find((o) => o.id === obraId)?.nombre ?? 'Obra';
    const { snapshot: actualizado } = await reactivarObra(obraId);
    aplicarSnapshot(actualizado, true);
    setObraActivaId(obraId);
    mostrarToast(
      `"${nombreObra}" reactivada`,
      'Volvió a estar visible para los operarios en obra.'
    );
  }

  async function handleEliminarObra(obraId: string) {
    const nombreObra =
      snapshot?.obras.find((o) => o.id === obraId)?.nombre ?? 'Obra';
    const { snapshot: actualizado } = await eliminarObraDefinitivamente(obraId);
    aplicarSnapshot(actualizado, true);
    if (obraActivaId === obraId) {
      setObraActivaId('');
      setPiloteSeleccionadoId(null);
    }
    mostrarToast(
      `"${nombreObra}" eliminada`,
      'Se borraron la obra, sus planos y sus registros.'
    );
  }

  async function handleReiniciarDemo() {
    const { snapshot: actualizado } = await reiniciarDatosDemo();
    aplicarSnapshot(actualizado, true);
    setObraActivaId(actualizado.obras[0]?.id ?? '');
    setPiloteSeleccionadoId(null);
    mostrarToast(
      'Datos de demostración restaurados',
      'Se restablecieron las obras de ejemplo en la nube.'
    );
  }

  // Puerta de acceso separada para /oficina
  if (esPortalOficina && !oficinaAutorizada) {
    return (
      <AccesoOficinaGate
        onDesbloquear={handleDesbloquearOficina}
        onVolverAObra={() => navegarA('/')}
      />
    );
  }

  if (cargando || !snapshot) {
    return (
      <div className="min-h-dvh bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-5 shadow-sm text-center space-y-2">
          <RefreshCw className="w-6 h-6 text-[#F59E0B] animate-spin mx-auto" />
          <p className="text-sm font-bold text-[#0F172A]">
            Sincronizando obras y planos...
          </p>
        </div>
      </div>
    );
  }

  const modoActual: ModoVista = esPortalOficina ? modoVistaOficina : 'obra';

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <Header
        esPortalOficina={esPortalOficina}
        obras={obrasVisibles}
        obraActiva={obraActiva}
        onCambiarObra={handleCambiarObra}
        modoVista={modoActual}
        onCambiarVista={esPortalOficina ? setModoVistaOficina : undefined}
        terminados={terminados}
        totalPilotes={pilotes.length}
        observados={observados}
        operarioActivo={operarioActivo}
        onCambiarOperario={
          !esPortalOficina ? () => setModalOperarioAbierto(true) : undefined
        }
        enNube={enNube}
        sincronizando={sincronizando}
        onRefrescarManual={() => void refrescarDesdeServidor(true)}
        onCopiarLinkObra={
          esPortalOficina ? () => void handleCopiarLinkObra() : undefined
        }
        onSalirOficina={esPortalOficina ? handleSalirOficina : undefined}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 py-4 sm:py-5">
        {!obraActiva ? (
          <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto mt-6">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-[#0F172A] flex items-center justify-center mx-auto">
              <Building2 className="w-7 h-7 text-[#F59E0B]" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A]">
                No hay obras activas cargadas
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                {esPortalOficina
                  ? 'Creá tu primera obra desde cero o reactivá una obra archivada para comenzar.'
                  : 'Oficina técnica todavía no habilitó ninguna obra activa. Tocá actualizar para verificar.'}
              </p>
            </div>
            {esPortalOficina ? (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setModalGestionObras({ abierto: true, tab: 'crear' })
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-sm font-extrabold cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>Crear nueva obra</span>
                </button>
                {cantidadArchivadas > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setModalGestionObras({ abierto: true, tab: 'archivadas' })
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-sm font-bold cursor-pointer"
                  >
                    Ver archivadas ({cantidadArchivadas})
                  </button>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void refrescarDesdeServidor(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] text-white text-sm font-bold cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${sincronizando ? 'animate-spin' : ''}`}
                />
                <span>Actualizar</span>
              </button>
            )}
          </div>
        ) : modoActual === 'obra' ? (
          planoActivo ? (
            <BlueprintViewer
              key={planoActivo.id}
              plano={planoActivo}
              pilotes={pilotes}
              piloteSeleccionadoId={piloteSeleccionadoId}
              onSeleccionarPilote={(p) => {
                if (!esPortalOficina && !operarioActivo) {
                  setModalOperarioAbierto(true);
                  return;
                }
                setPiloteSeleccionadoId(p.id);
              }}
              onAgregarPinEnCoordenada={
                esPortalOficina
                  ? (posX, posY) => setCoordenadaNuevoPin({ posX, posY })
                  : undefined
              }
              onRotarPlano={handleRotarPlano}
              onActualizarCoordenadas={
                esPortalOficina
                  ? (actualizaciones, msg) =>
                      void handleActualizarCoordenadas(actualizaciones, msg)
                  : undefined
              }
            />
          ) : (
            <div className="bg-white rounded-2xl border-2 border-dashed border-amber-300 p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto mt-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-100 text-[#0F172A] flex items-center justify-center mx-auto">
                <ScanLine className="w-7 h-7 text-amber-700" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-[#0F172A]">
                  {obraActiva.nombre} aún no tiene plano cargado
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {esPortalOficina
                    ? 'Subí el archivo PDF o imagen del plano para escanear los pozos y habilitarlos en obra.'
                    : 'Solicitá a Oficina Técnica que cargue el plano de esta obra. Apenas lo suban aparecerá acá automáticamente.'}
                </p>
              </div>
              {esPortalOficina ? (
                <button
                  type="button"
                  onClick={() => setModalPlanoAbierto(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-extrabold cursor-pointer"
                >
                  <ScanLine className="w-4 h-4 text-[#F59E0B]" />
                  <span>Subir plano ahora</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void refrescarDesdeServidor(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] text-white text-sm font-bold cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${sincronizando ? 'animate-spin' : ''}`}
                  />
                  <span>Verificar si ya se subió</span>
                </button>
              )}
            </div>
          )
        ) : (
          <OfficeDashboard
            obra={obraActiva}
            plano={planoActivo}
            pilotes={pilotes}
            cantidadArchivadas={cantidadArchivadas}
            onAbrirDetallePilote={(p) => setPiloteSeleccionadoId(p.id)}
            onAbrirModalPlano={() => setModalPlanoAbierto(true)}
            onAbrirNuevaObra={() =>
              setModalGestionObras({ abierto: true, tab: 'crear' })
            }
            onAbrirGestionObras={() =>
              setModalGestionObras({ abierto: true, tab: 'activas' })
            }
            onExportadoCsv={(nombreArchivo, cantidad) =>
              mostrarToast(
                'Parte Diario exportado en CSV',
                `${nombreArchivo} (${cantidad} registros)`
              )
            }
          />
        )}
      </main>

      {/* Pie discreto */}
      <footer className="mt-auto border-t border-slate-200 bg-white/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            PILOTAR · {esPortalOficina ? 'Portal Oficina Técnica' : 'App de Campo para Operarios'} · Sincronizado en tiempo real
          </span>
          {esPortalOficina ? (
            <button
              id="btn-restaurar-demo"
              type="button"
              onClick={handleReiniciarDemo}
              className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-[#0F172A] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar datos demo</span>
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-500">
                Operario: {operarioActivo ?? 'Sin seleccionar'}
              </span>
              <button
                id="btn-acceso-oficina-footer"
                type="button"
                onClick={() => navegarA('/oficina')}
                className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-[#0F172A] px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                title="Ingresar al portal de Oficina Técnica (requiere PIN)"
              >
                <Lock className="w-3 h-3" />
                <span>Acceso Oficina</span>
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Selector obligatorio de operario al abrir Vista Obra */}
      {!esPortalOficina ? (
        <SelectorOperarioModal
          abierto={modalOperarioAbierto || !operarioActivo}
          operarioActual={operarioActivo}
          puedeCerrar={Boolean(operarioActivo)}
          onSeleccionar={handleSeleccionarOperario}
          onCerrar={() => setModalOperarioAbierto(false)}
          onIrAOficina={() => navegarA('/oficina')}
        />
      ) : null}

      {/* Panel de carga de medidas */}
      <PiloteSheet
        key={
          piloteSeleccionado
            ? `${piloteSeleccionado.id}-${piloteSeleccionado.registro.actualizado_en ?? 'nuevo'}-${operarioActivo ?? ''}`
            : 'cerrado'
        }
        pilote={piloteSeleccionado}
        operarioActivo={!esPortalOficina ? operarioActivo : null}
        onCerrar={() => setPiloteSeleccionadoId(null)}
        onGuardar={handleGuardarRegistro}
      />

      {/* Modales exclusivos de Oficina */}
      {esPortalOficina && obraActiva ? (
        <BlueprintScanModal
          abierto={modalPlanoAbierto}
          obraNombre={obraActiva.nombre}
          onCerrar={() => setModalPlanoAbierto(false)}
          onAplicarPlano={handleAplicarNuevoPlano}
        />
      ) : null}

      {esPortalOficina ? (
        <GestionObrasModal
          key={`${modalGestionObras.abierto}-${modalGestionObras.tab}`}
          abierto={modalGestionObras.abierto}
          tabInicial={modalGestionObras.tab}
          snapshot={snapshot}
          obraActivaId={obraActiva?.id ?? ''}
          onCerrar={() =>
            setModalGestionObras((prev) => ({ ...prev, abierto: false }))
          }
          onSeleccionarObra={handleCambiarObra}
          onCrearObra={handleCrearObra}
          onArchivarObra={handleArchivarObra}
          onReactivarObra={handleReactivarObra}
          onEliminarObra={handleEliminarObra}
        />
      ) : null}

      {esPortalOficina ? (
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
      ) : null}

      <Toast toast={toast} onCerrar={() => setToast(null)} />
    </div>
  );
}
