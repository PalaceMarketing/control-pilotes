import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ImagePlus,
  Lock,
  Ruler,
  Send,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FOTOS_DEMO_OBRA, OPERARIOS_SUGERIDOS } from '../data/mockData';
import type {
  EstadoPilote,
  PiloteConRegistro,
  RegistroObraInput,
} from '../types/database';
import {
  calcularHormigonTeorico,
  ESTADO_CONFIG,
  ESTADOS_ORDEN,
  formatDiametroCm,
  formatEtiquetaProfundidad,
  formatFechaHoraAR,
  formatMetros,
  parseNumeroInput,
  resolverCampanaRealizada,
} from '../utils/formatters';

interface PiloteSheetProps {
  pilote: PiloteConRegistro | null;
  operarioActivo?: string | null;
  onCerrar: () => void;
  onGuardar: (piloteId: string, datos: RegistroObraInput) => Promise<void>;
}

const NOTAS_RAPIDAS = [
  'Se encontró napa freática',
  'Suelo firme / tosca en fondo',
  'Armadura verificada OK',
  'Hormigonado continuo sin incidencias',
];

export function PiloteSheet({
  pilote,
  operarioActivo,
  onCerrar,
  onGuardar,
}: PiloteSheetProps) {
  const regInicial = pilote?.registro;
  const [estado, setEstado] = useState<EstadoPilote>(
    regInicial?.estado ?? 'pendiente'
  );
  const [profReal, setProfReal] = useState(
    regInicial && regInicial.profundidad_real_m !== null
      ? Number(regInicial.profundidad_real_m.toFixed(2)).toString()
      : ''
  );
  const [campanaRealizada, setCampanaRealizada] = useState<boolean>(
    pilote && regInicial
      ? resolverCampanaRealizada(pilote, regInicial)
      : Boolean(pilote?.tiene_campana)
  );
  const [hormigonM3, setHormigonM3] = useState(
    regInicial && regInicial.hormigon_m3 !== null
      ? regInicial.hormigon_m3.toFixed(2)
      : ''
  );
  const [operario, setOperario] = useState(
    operarioActivo || regInicial?.operario || ''
  );
  const [observaciones, setObservaciones] = useState(
    regInicial?.observaciones || ''
  );
  const [fotoUrl, setFotoUrl] = useState<string | null>(
    regInicial?.foto_url ?? null
  );
  const [fotoNombre, setFotoNombre] = useState<string | null>(
    regInicial?.foto_nombre ?? null
  );
  const [guardando, setGuardando] = useState(false);
  const [indiceFotoDemo, setIndiceFotoDemo] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!pilote) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onCerrar();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pilote, onCerrar]);

  if (!pilote) return null;

  // Diámetros autocompletados directamente desde lo marcado en el plano para este pozo
  const diametroFusteAutoM = pilote.diametro_proyecto_m;
  const diametroCampanaAutoM =
    pilote.diametro_campana_proyecto_m ??
    Number((pilote.diametro_proyecto_m * 2).toFixed(2));

  const volumenTeorico = calcularHormigonTeorico({
    diametro_proyecto_m: diametroFusteAutoM,
    profundidad_teorica_m:
      parseNumeroInput(profReal) ?? pilote.profundidad_teorica_m,
    tiene_campana: campanaRealizada,
    diametro_campana_proyecto_m: campanaRealizada ? diametroCampanaAutoM : null,
  });

  const hormigonNum = parseNumeroInput(hormigonM3);
  const desvioHormigonPct =
    hormigonNum !== null && volumenTeorico > 0
      ? Math.round(((hormigonNum - volumenTeorico) / volumenTeorico) * 100)
      : null;

  const profRealNum = parseNumeroInput(profReal);
  const etiquetaPreviewPlano = formatEtiquetaProfundidad(
    profRealNum,
    campanaRealizada
  );

  function handleCopiarValoresProyecto() {
    if (!pilote) return;
    setProfReal(Number(pilote.profundidad_teorica_m.toFixed(2)).toString());
    setCampanaRealizada(pilote.tiene_campana);
    if (!hormigonM3) {
      const vol = calcularHormigonTeorico(pilote);
      setHormigonM3(vol.toFixed(2));
    }
  }

  function handleArchivoFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFotoUrl(reader.result);
        setFotoNombre(file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleSimularFotoObra() {
    const foto = FOTOS_DEMO_OBRA[indiceFotoDemo % FOTOS_DEMO_OBRA.length];
    setFotoUrl(foto.url);
    setFotoNombre(`${pilote?.codigo.toLowerCase()}-${foto.nombre}`);
    setIndiceFotoDemo((prev) => prev + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pilote) return;
    setGuardando(true);
    try {
      await onGuardar(pilote.id, {
        estado,
        profundidad_real_m: parseNumeroInput(profReal),
        // Autocompletados automáticamente según lo marcado en el plano del pozo
        diametro_fuste_real_m: diametroFusteAutoM,
        campana_realizada: campanaRealizada,
        diametro_campana_real_m: campanaRealizada ? diametroCampanaAutoM : null,
        hormigon_m3: parseNumeroInput(hormigonM3),
        operario,
        observaciones,
        foto_url: fotoUrl,
        foto_nombre: fotoNombre,
      });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-panel-pilote"
      onClick={onCerrar}
    >
      {/* Contenedor: Bottom Sheet en móvil / Drawer lateral en escritorio */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[490px] max-h-[93dvh] md:max-h-full md:h-full bg-white rounded-t-3xl md:rounded-none md:rounded-l-2xl shadow-2xl flex flex-col overflow-hidden animate-slide-up md:animate-slide-in-right border-t md:border-t-0 md:border-l border-slate-200"
      >
        {/* Indicador de arrastre móvil */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden bg-[#0F172A]">
          <span className="w-12 h-1.5 rounded-full bg-slate-600" />
        </div>

        {/* Encabezado oscuro de alto contraste */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#0F172A] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <span
              className={`w-11 h-11 rounded-xl font-mono-tech font-extrabold text-base flex items-center justify-center border-2 shadow-sm ${ESTADO_CONFIG[estado].pinBg} ${ESTADO_CONFIG[estado].pinText} ${ESTADO_CONFIG[estado].pinBorder}`}
            >
              {pilote.codigo}
            </span>
            <div>
              <h2
                id="titulo-panel-pilote"
                className="text-base sm:text-lg font-extrabold tracking-tight leading-tight"
              >
                Pozo / Pilote {pilote.codigo}
              </h2>
              <p className="text-xs text-slate-300 font-medium">
                Eje {pilote.eje_x} · Línea {pilote.eje_y}
                {pilote.registro.actualizado_en
                  ? ` · Act. ${formatFechaHoraAR(pilote.registro.actualizado_en)}`
                  : ' · Sin partes previos'}
              </p>
            </div>
          </div>

          <button
            id="btn-cerrar-panel-pilote"
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar panel de pilote"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido desplazable */}
        <form
          id="form-carga-pilote"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-[#F8FAFC]"
        >
          {/* BLOQUE 1: Datos de Proyecto (Autocompletados del plano, solo lectura) */}
          <div className="bg-white rounded-xl border-2 border-slate-200 p-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1.5">
                <Ruler className="w-4 h-4 text-[#F59E0B]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                  Datos del Plano (Autocompletados)
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-300">
                <Lock className="w-3 h-3" />
                Fijos
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Diámetro pozo
                </p>
                <p
                  id="dato-diametro-auto"
                  className="font-mono-tech text-base font-extrabold text-[#0F172A] mt-0.5 leading-tight"
                >
                  Ø {formatDiametroCm(diametroFusteAutoM)}
                </p>
                <p className="font-mono-tech text-[10px] text-slate-500 mt-0.5">
                  ({formatMetros(diametroFusteAutoM)})
                </p>
              </div>

              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Campana plano
                </p>
                <p
                  id="dato-campana-auto"
                  className="font-mono-tech text-base font-extrabold text-[#0F172A] mt-0.5 leading-tight"
                >
                  {pilote.tiene_campana
                    ? `Ø ${formatDiametroCm(diametroCampanaAutoM)}`
                    : 'Sin camp.'}
                </p>
                <p className="font-mono-tech text-[10px] text-slate-500 mt-0.5">
                  {pilote.tiene_campana
                    ? `(${formatMetros(diametroCampanaAutoM)})`
                    : 'Solo fuste'}
                </p>
              </div>

              <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Prof. teórica
                </p>
                <p className="font-mono-tech text-base font-extrabold text-[#0F172A] mt-0.5 leading-tight">
                  {formatMetros(pilote.profundidad_teorica_m)}
                </p>
                <p className="font-mono-tech text-[10px] text-slate-500 mt-0.5">
                  ~{volumenTeorico.toFixed(2)} m³
                </p>
              </div>
            </div>
          </div>

          {/* BLOQUE 2: Carga rápida de obra */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Datos de Ejecución en Obra
              </h3>
              <button
                type="button"
                onClick={handleCopiarValoresProyecto}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0F172A] bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg border border-slate-300 transition-colors cursor-pointer"
              >
                <ClipboardCopy className="w-3.5 h-3.5 text-amber-600" />
                <span>Completar s/plano</span>
              </button>
            </div>

            {/* Selector de Estado */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Estado del pozo
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ESTADOS_ORDEN.map((est) => {
                  const cfg = ESTADO_CONFIG[est];
                  const activo = estado === est;
                  return (
                    <button
                      key={est}
                      id={`estado-btn-${est}`}
                      type="button"
                      onClick={() => setEstado(est)}
                      className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-bold border-2 transition-all cursor-pointer ${
                        activo
                          ? cfg.buttonActive
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          activo ? 'bg-current opacity-90' : cfg.dotColor
                        }`}
                      />
                      <span>{cfg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Profundidad final + ¿Se hizo campana? (solo Sí / No) */}
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="input-prof-real"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Profundidad final alcanzada (m)
                  </label>
                  {etiquetaPreviewPlano ? (
                    <span
                      id="preview-etiqueta-plano"
                      className="font-mono-tech text-[11px] font-extrabold px-2 py-0.5 rounded bg-emerald-100 text-emerald-950 border border-emerald-400"
                    >
                      En plano: {etiquetaPreviewPlano}
                    </span>
                  ) : null}
                </div>
                <div className="relative">
                  <input
                    id="input-prof-real"
                    type="text"
                    inputMode="decimal"
                    value={profReal}
                    onChange={(e) => setProfReal(e.target.value)}
                    placeholder={`Ej: ${Number(pilote.profundidad_teorica_m.toFixed(2))}`}
                    className="w-full font-mono-tech font-extrabold text-lg bg-slate-50 focus:bg-white text-[#0F172A] pl-3.5 pr-10 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500">
                    m
                  </span>
                </div>
              </div>

              {/* Solo Sí / No para la campana — sin llenar diámetros */}
              <div>
                <span className="block text-xs font-bold text-slate-700 mb-1.5">
                  ¿Se hizo campana? (diámetros autocompletados del plano)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    id="btn-campana-si"
                    type="button"
                    onClick={() => setCampanaRealizada(true)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold border-2 transition-all cursor-pointer ${
                      campanaRealizada
                        ? 'bg-amber-500 text-[#0F172A] border-amber-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {campanaRealizada ? (
                      <Check className="w-4 h-4 stroke-[2.8]" />
                    ) : null}
                    <span>Sí · c/c ({formatDiametroCm(diametroCampanaAutoM)})</span>
                  </button>

                  <button
                    id="btn-campana-no"
                    type="button"
                    onClick={() => setCampanaRealizada(false)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold border-2 transition-all cursor-pointer ${
                      !campanaRealizada
                        ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {!campanaRealizada ? (
                      <Check className="w-4 h-4 stroke-[2.8]" />
                    ) : null}
                    <span>No · s/c (Sin camp.)</span>
                  </button>
                </div>
              </div>

              {/* Hormigón */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="input-hormigon"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Hormigón colado (m³)
                  </label>
                  {desvioHormigonPct !== null ? (
                    <span
                      className={`font-mono-tech text-[11px] font-bold px-1.5 py-0.5 rounded ${
                        Math.abs(desvioHormigonPct) > 15
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {desvioHormigonPct >= 0 ? '+' : ''}
                      {desvioHormigonPct}% s/teór.
                    </span>
                  ) : null}
                </div>
                <div className="relative">
                  <input
                    id="input-hormigon"
                    type="text"
                    inputMode="decimal"
                    value={hormigonM3}
                    onChange={(e) => setHormigonM3(e.target.value)}
                    placeholder={`Teórico estimado: ${volumenTeorico.toFixed(2)}`}
                    className="w-full font-mono-tech font-bold text-base bg-slate-50 focus:bg-white text-[#0F172A] pl-3 pr-10 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                    m³
                  </span>
                </div>
              </div>
            </div>

            {/* Nombre del operario */}
            <div>
              <label
                htmlFor="input-operario"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Nombre del operario / encargado
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="input-operario"
                  type="text"
                  value={operario}
                  onChange={(e) => setOperario(e.target.value)}
                  placeholder="Ej: Mateo"
                  className="w-full text-sm font-semibold bg-slate-50 focus:bg-white text-[#0F172A] pl-9 pr-3 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {OPERARIOS_SUGERIDOS.slice(0, 4).map((nombre) => (
                  <button
                    key={nombre}
                    type="button"
                    onClick={() => setOperario(nombre)}
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                      operario === nombre
                        ? 'bg-[#0F172A] text-white border-[#0F172A]'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {nombre}
                  </button>
                ))}
              </div>
            </div>

            {/* Observaciones / incidencias */}
            <div>
              <label
                htmlFor="input-observaciones"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Observaciones / incidencias en obra
              </label>
              <textarea
                id="input-observaciones"
                rows={3}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder='Ej: "Se encontró napa a los 4.20 m"'
                className="w-full text-sm font-medium bg-slate-50 focus:bg-white text-[#0F172A] p-3 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none resize-none"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {NOTAS_RAPIDAS.map((nota) => (
                  <button
                    key={nota}
                    type="button"
                    onClick={() =>
                      setObservaciones((prev) =>
                        prev ? `${prev.trim()}. ${nota}.` : `${nota}.`
                      )
                    }
                    className="text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded-md border border-slate-200 cursor-pointer transition-colors"
                  >
                    + {nota}
                  </button>
                ))}
              </div>
            </div>

            {/* Foto de la perforación / armadura */}
            <div>
              <span className="block text-xs font-bold text-slate-700 mb-2">
                Registro fotográfico (perforación / armadura)
              </span>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleArchivoFoto}
                className="hidden"
              />

              {fotoUrl ? (
                <div className="relative rounded-xl overflow-hidden border-2 border-slate-200 bg-slate-900">
                  <img
                    src={fotoUrl}
                    alt={`Foto del pilote ${pilote.codigo}`}
                    className="w-full h-44 object-cover"
                  />
                  <div className="px-3 py-2 bg-[#0F172A]/95 text-white flex items-center justify-between gap-2">
                    <span className="text-xs font-mono-tech truncate flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      {fotoNombre || 'registro-obra.jpg'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        Cambiar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFotoUrl(null);
                          setFotoNombre(null);
                        }}
                        aria-label="Eliminar foto"
                        className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    id="btn-subir-foto"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0F172A] bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0F172A] transition-colors cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-slate-600" />
                    <span>Tomar / subir foto</span>
                  </button>
                  <button
                    id="btn-simular-foto"
                    type="button"
                    onClick={handleSimularFotoObra}
                    className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl border-2 border-dashed border-amber-400 hover:border-amber-600 bg-amber-50/70 hover:bg-amber-100/70 text-xs font-bold text-amber-950 transition-colors cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 text-amber-700" />
                    <span>Simular captura obra</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Footer fijo con botón principal grande */}
        <div className="p-4 bg-white border-t border-slate-200 shrink-0">
          <button
            id="btn-guardar-enviar-oficina"
            type="submit"
            form="form-carga-pilote"
            disabled={guardando}
            className="w-full h-12 sm:h-13 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] active:scale-[0.99] disabled:opacity-60 text-[#0F172A] font-extrabold text-sm sm:text-base shadow-md flex items-center justify-center gap-2.5 transition-all cursor-pointer"
          >
            <Send className="w-4 h-4 stroke-[2.5]" />
            <span>
              {guardando
                ? 'Enviando a oficina...'
                : 'Guardar y enviar a oficina'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
