import {
  Archive,
  ArchiveRestore,
  Building2,
  CheckCircle2,
  FolderOpen,
  MapPin,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  DatabaseSnapshot,
  NuevaObraInput,
  Obra,
} from '../types/database';

export type TabGestionObras = 'crear' | 'activas' | 'archivadas';

interface GestionObrasModalProps {
  abierto: boolean;
  tabInicial: TabGestionObras;
  snapshot: DatabaseSnapshot;
  obraActivaId: string;
  onCerrar: () => void;
  onSeleccionarObra: (obraId: string) => void;
  onCrearObra: (
    input: NuevaObraInput,
    abrirSubidaPlano: boolean
  ) => Promise<void>;
  onArchivarObra: (obraId: string) => Promise<void>;
  onReactivarObra: (obraId: string) => Promise<void>;
  onEliminarObra: (obraId: string) => Promise<void>;
}

export function GestionObrasModal({
  abierto,
  tabInicial,
  snapshot,
  obraActivaId,
  onCerrar,
  onSeleccionarObra,
  onCrearObra,
  onArchivarObra,
  onReactivarObra,
  onEliminarObra,
}: GestionObrasModalProps) {
  const [tab, setTab] = useState<TabGestionObras>(tabInicial);
  const [nombre, setNombre] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [cliente, setCliente] = useState('');
  const [codigoObra, setCodigoObra] = useState('');
  const [abrirPlanoAlCrear, setAbrirPlanoAlCrear] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [confirmandoEliminarId, setConfirmandoEliminarId] = useState<
    string | null
  >(null);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);

  if (!abierto) return null;

  const obrasActivas = snapshot.obras.filter((o) => o.activa);
  const obrasArchivadas = snapshot.obras.filter((o) => !o.activa);

  function resumenObra(obra: Obra) {
    const pilotesObra = snapshot.pilotes.filter((p) => p.obra_id === obra.id);
    const terminados = snapshot.registros_obra.filter(
      (r) => r.obra_id === obra.id && r.estado === 'terminado'
    ).length;
    const tienePlano = snapshot.planos.some((pl) => pl.obra_id === obra.id);
    return {
      total: pilotesObra.length,
      terminados,
      tienePlano,
    };
  }

  async function handleCrearSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorForm(null);
    if (!nombre.trim()) {
      setErrorForm('Ingresá un nombre para identificar la nueva obra.');
      return;
    }
    setGuardando(true);
    try {
      await onCrearObra(
        {
          nombre: nombre.trim(),
          ubicacion: ubicacion.trim(),
          cliente: cliente.trim(),
          codigo_obra: codigoObra.trim() || undefined,
        },
        abrirPlanoAlCrear
      );
      setNombre('');
      setUbicacion('');
      setCliente('');
      setCodigoObra('');
      onCerrar();
    } catch (err) {
      setErrorForm(
        err instanceof Error ? err.message : 'No se pudo crear la obra.'
      );
    } finally {
      setGuardando(false);
    }
  }

  async function handleArchivar(obraId: string) {
    setProcesandoId(obraId);
    try {
      await onArchivarObra(obraId);
      setConfirmandoEliminarId(null);
    } finally {
      setProcesandoId(null);
    }
  }

  async function handleReactivar(obraId: string) {
    setProcesandoId(obraId);
    try {
      await onReactivarObra(obraId);
      setConfirmandoEliminarId(null);
    } finally {
      setProcesandoId(null);
    }
  }

  async function handleEliminarConfirmado(obraId: string) {
    setProcesandoId(obraId);
    try {
      await onEliminarObra(obraId);
      setConfirmandoEliminarId(null);
    } finally {
      setProcesandoId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-gestion-obras"
      onClick={onCerrar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="titulo-gestion-obras"
                className="text-base sm:text-lg font-extrabold tracking-tight"
              >
                Gestión de Obras
              </h2>
              <p className="text-xs text-slate-300">
                Creá obras desde cero, archivá obras finalizadas o eliminalas
              </p>
            </div>
          </div>

          <button
            id="btn-cerrar-gestion-obras"
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar gestión de obras"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pestañas */}
        <div className="px-4 sm:px-5 pt-3 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            id="tab-obras-crear"
            type="button"
            onClick={() => setTab('crear')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-extrabold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'crear'
                ? 'border-[#F59E0B] text-[#0F172A] bg-white rounded-t-lg'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Plus className="w-4 h-4 text-[#F59E0B]" />
            <span>Nueva obra</span>
          </button>

          <button
            id="tab-obras-activas"
            type="button"
            onClick={() => setTab('activas')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-extrabold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'activas'
                ? 'border-[#0F172A] text-[#0F172A] bg-white rounded-t-lg'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            <span>Activas ({obrasActivas.length})</span>
          </button>

          <button
            id="tab-obras-archivadas"
            type="button"
            onClick={() => setTab('archivadas')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-extrabold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'archivadas'
                ? 'border-[#0F172A] text-[#0F172A] bg-white rounded-t-lg'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Archive className="w-4 h-4" />
            <span>Archivadas ({obrasArchivadas.length})</span>
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#F8FAFC]">
          {tab === 'crear' ? (
            <form
              id="form-crear-obra"
              onSubmit={handleCrearSubmit}
              className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs"
            >
              <div>
                <label
                  htmlFor="input-nueva-obra-nombre"
                  className="block text-xs font-extrabold uppercase tracking-wide text-slate-700 mb-1.5"
                >
                  Nombre de la obra *
                </label>
                <input
                  id="input-nueva-obra-nombre"
                  type="text"
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej: Edificio Mirador - Barrio General Paz"
                  className="w-full text-sm font-semibold bg-slate-50 focus:bg-white text-[#0F172A] px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="input-nueva-obra-ubicacion"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Ubicación / Dirección
                  </label>
                  <input
                    id="input-nueva-obra-ubicacion"
                    type="text"
                    value={ubicacion}
                    onChange={(e) => setUbicacion(e.target.value)}
                    placeholder="Ej: Av. 24 de Septiembre 1420, Córdoba"
                    className="w-full text-sm font-medium bg-slate-50 focus:bg-white text-[#0F172A] px-3 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="input-nueva-obra-cliente"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Cliente / Estudio
                  </label>
                  <input
                    id="input-nueva-obra-cliente"
                    type="text"
                    value={cliente}
                    onChange={(e) => setCliente(e.target.value)}
                    placeholder="Ej: Desarrollos Norte S.A."
                    className="w-full text-sm font-medium bg-slate-50 focus:bg-white text-[#0F172A] px-3 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="input-nueva-obra-codigo"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Código interno (opcional)
                </label>
                <input
                  id="input-nueva-obra-codigo"
                  type="text"
                  value={codigoObra}
                  onChange={(e) => setCodigoObra(e.target.value)}
                  placeholder="Si lo dejás vacío se genera automático (ej: OBR-EDMI-003)"
                  className="w-full font-mono-tech text-sm font-semibold bg-slate-50 focus:bg-white text-[#0F172A] px-3 py-2.5 rounded-xl border-2 border-slate-300 focus:border-[#0F172A] focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={abrirPlanoAlCrear}
                  onChange={(e) => setAbrirPlanoAlCrear(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0F172A] cursor-pointer"
                />
                <span className="text-xs font-semibold text-amber-950 leading-relaxed">
                  <strong>Abrir subida de plano inmediatamente</strong> al crear la obra
                  para cargar tu PDF o imagen real y escanear los pozos con IA.
                </span>
              </label>

              {errorForm ? (
                <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {errorForm}
                </p>
              ) : null}

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onCerrar}
                  className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirmar-crear-obra"
                  type="submit"
                  disabled={guardando}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0F172A] text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer transition-colors"
                >
                  {abrirPlanoAlCrear ? (
                    <Upload className="w-4 h-4 stroke-[2.5]" />
                  ) : (
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  )}
                  <span>
                    {guardando
                      ? 'Creando obra...'
                      : abrirPlanoAlCrear
                        ? 'Crear obra y subir plano'
                        : 'Crear obra'}
                  </span>
                </button>
              </div>
            </form>
          ) : null}

          {tab === 'activas' ? (
            <div className="space-y-2.5">
              {obrasActivas.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center">
                  <p className="text-sm font-bold text-slate-700">
                    No hay obras activas en este momento.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('crear')}
                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F59E0B] text-[#0F172A] text-xs font-extrabold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Crear primera obra
                  </button>
                </div>
              ) : (
                obrasActivas.map((obra) => {
                  const stats = resumenObra(obra);
                  const esActual = obra.id === obraActivaId;
                  const confirmando = confirmandoEliminarId === obra.id;
                  const ocupada = procesandoId === obra.id;

                  return (
                    <div
                      key={obra.id}
                      className={`bg-white rounded-xl border p-4 shadow-xs transition-colors ${
                        esActual
                          ? 'border-[#F59E0B] ring-2 ring-[#F59E0B]/20'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-tech text-[11px] font-bold bg-slate-100 text-[#0F172A] px-2 py-0.5 rounded border border-slate-300">
                              {obra.codigo_obra}
                            </span>
                            {esActual ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                <CheckCircle2 className="w-3 h-3" />
                                Seleccionada
                              </span>
                            ) : null}
                            {!stats.tienePlano ? (
                              <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                                Sin plano cargado
                              </span>
                            ) : null}
                          </div>
                          <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] mt-1">
                            {obra.nombre}
                          </h3>
                          <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{obra.ubicacion}</span>
                          </p>
                          <p className="text-xs font-semibold text-slate-500 mt-1.5">
                            Avance:{' '}
                            <span className="font-mono-tech font-bold text-[#0F172A]">
                              {stats.terminados} / {stats.total}
                            </span>{' '}
                            pilotes terminados
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {!esActual ? (
                            <button
                              type="button"
                              disabled={ocupada}
                              onClick={() => {
                                onSeleccionarObra(obra.id);
                                onCerrar();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                            >
                              Abrir
                            </button>
                          ) : null}

                          <button
                            id={`btn-archivar-obra-${obra.id}`}
                            type="button"
                            disabled={ocupada}
                            onClick={() => handleArchivar(obra.id)}
                            title="Archivar obra terminada (se oculta para los operarios pero se conservan los datos)"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-950 border border-slate-300 text-xs font-bold cursor-pointer transition-colors"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archivar</span>
                          </button>

                          {confirmando ? (
                            <div className="flex items-center gap-1 bg-red-50 border border-red-300 rounded-lg p-1">
                              <button
                                id={`btn-confirmar-eliminar-${obra.id}`}
                                type="button"
                                disabled={ocupada}
                                onClick={() => handleEliminarConfirmado(obra.id)}
                                className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-extrabold cursor-pointer"
                              >
                                Sí, borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmandoEliminarId(null)}
                                className="px-2 py-1 rounded text-slate-600 hover:bg-white text-[11px] font-bold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              id={`btn-eliminar-obra-${obra.id}`}
                              type="button"
                              disabled={ocupada}
                              onClick={() => setConfirmandoEliminarId(obra.id)}
                              title="Eliminar obra y todos sus pilotes definitivamente"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-red-600 border border-red-200 text-xs font-bold cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {tab === 'archivadas' ? (
            <div className="space-y-2.5">
              {obrasArchivadas.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center">
                  <Archive className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700">
                    Todavía no hay obras archivadas.
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Cuando termines una obra, podés archivarla desde &ldquo;Activas&rdquo; para
                    ocultarla del celular de obra sin perder su historial ni los partes CSV.
                  </p>
                </div>
              ) : (
                obrasArchivadas.map((obra) => {
                  const stats = resumenObra(obra);
                  const confirmando = confirmandoEliminarId === obra.id;
                  const ocupada = procesandoId === obra.id;

                  return (
                    <div
                      key={obra.id}
                      className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-tech text-[11px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-300">
                              {obra.codigo_obra}
                            </span>
                            <span className="text-[11px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                              Archivada
                            </span>
                          </div>
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-800 mt-1">
                            {obra.nombre}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {obra.ubicacion} · {stats.terminados} / {stats.total} pilotes terminados
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={ocupada}
                            onClick={() => {
                              onSeleccionarObra(obra.id);
                              onCerrar();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer"
                          >
                            Ver / CSV
                          </button>

                          <button
                            id={`btn-reactivar-obra-${obra.id}`}
                            type="button"
                            disabled={ocupada}
                            onClick={() => handleReactivar(obra.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>Reactivar</span>
                          </button>

                          {confirmando ? (
                            <div className="flex items-center gap-1 bg-red-50 border border-red-300 rounded-lg p-1">
                              <button
                                id={`btn-confirmar-eliminar-${obra.id}`}
                                type="button"
                                disabled={ocupada}
                                onClick={() => handleEliminarConfirmado(obra.id)}
                                className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-extrabold cursor-pointer"
                              >
                                Sí, borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmandoEliminarId(null)}
                                className="px-2 py-1 rounded text-slate-600 hover:bg-white text-[11px] font-bold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              id={`btn-eliminar-obra-${obra.id}`}
                              type="button"
                              disabled={ocupada}
                              onClick={() => setConfirmandoEliminarId(obra.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-red-600 border border-red-200 text-xs font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
