import {
  crearMockDatabaseInicial,
  type MockDatabaseSnapshot,
} from '../data/mockData';
import type {
  DatabaseSnapshot,
  NuevaObraInput,
  NuevoPiloteInput,
  Obra,
  Pilote,
  PiloteConRegistro,
  Plano,
  RegistroObra,
  RegistroObraInput,
  RotacionPlano,
} from '../types/database';
import { apiUrl } from '../utils/apiBase';

const STORAGE_KEY = 'pilotar_control_pilotes_db_v4';

let memoryCache: DatabaseSnapshot | null = null;
let nubeDisponible = true;

function esSnapshotValido(data: unknown): data is DatabaseSnapshot {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<DatabaseSnapshot>;
  return (
    Array.isArray(obj.obras) &&
    Array.isArray(obj.planos) &&
    Array.isArray(obj.pilotes) &&
    Array.isArray(obj.registros_obra)
  );
}

function guardarCacheLocal(snapshot: DatabaseSnapshot): void {
  memoryCache = snapshot;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Si se excede cuota localStorage, conservamos el cache en memoria
  }
}

function leerCacheLocal(): DatabaseSnapshot {
  if (memoryCache) return memoryCache;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (esSnapshotValido(parsed)) {
        memoryCache = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback limpio
  }
  const inicial: DatabaseSnapshot = {
    ...crearMockDatabaseInicial(),
    updated_at: new Date().toISOString(),
  };
  guardarCacheLocal(inicial);
  return inicial;
}

export function extraerDatosObraDesdeSnapshot(
  db: DatabaseSnapshot,
  obraId: string
): { plano: Plano | null; pilotes: PiloteConRegistro[] } {
  const planosObra = db.planos.filter((p) => p.obra_id === obraId);
  const plano = planosObra.length > 0 ? planosObra[planosObra.length - 1] : null;

  const registroPorPilote = new Map<string, RegistroObra>();
  for (const reg of db.registros_obra) {
    if (reg.obra_id === obraId) {
      registroPorPilote.set(reg.pilote_id, reg);
    }
  }

  const pilotes: PiloteConRegistro[] = db.pilotes
    .filter((p) => p.obra_id === obraId)
    .map((pilote) => {
      const existente = registroPorPilote.get(pilote.id);
      const registro: RegistroObra = existente ?? {
        id: `reg-${pilote.id}`,
        pilote_id: pilote.id,
        obra_id: obraId,
        estado: 'pendiente',
        profundidad_real_m: null,
        diametro_fuste_real_m: null,
        diametro_campana_real_m: null,
        hormigon_m3: null,
        operario: '',
        observaciones: '',
        foto_url: null,
        foto_nombre: null,
        actualizado_en: null,
      };
      return { ...pilote, registro };
    });

  return { plano, pilotes };
}

export function estaSincronizadoEnNube(): boolean {
  return nubeDisponible;
}

/**
 * Obtiene el estado compartido desde la nube (/api/datos).
 * Si la base remota está vacía (primer arranque), la inicializa con los datos de ejemplo una sola vez.
 */
export async function sincronizarEstadoRemoto(): Promise<{
  snapshot: DatabaseSnapshot;
  enNube: boolean;
}> {
  try {
    const resp = await fetch(apiUrl(`/api/datos?t=${Date.now()}`), {
      cache: 'no-store',
    });

    if (resp.ok) {
      const data = (await resp.json()) as {
        snapshot: DatabaseSnapshot | null;
      };
      nubeDisponible = true;

      if (esSnapshotValido(data.snapshot)) {
        guardarCacheLocal(data.snapshot);
        return { snapshot: data.snapshot, enNube: true };
      }

      // Primer inicio en la nube: sembrar obras demo una sola vez
      const inicial: MockDatabaseSnapshot = crearMockDatabaseInicial();
      const seedResp = await fetch(apiUrl('/api/datos'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'inicializar_si_vacio',
          snapshot: inicial,
        }),
      });
      if (seedResp.ok) {
        const seeded = (await seedResp.json()) as {
          snapshot: DatabaseSnapshot;
        };
        if (esSnapshotValido(seeded.snapshot)) {
          guardarCacheLocal(seeded.snapshot);
          return { snapshot: seeded.snapshot, enNube: true };
        }
      }
    }
  } catch {
    // Fallback temporal a cache local si no hay conexión
  }

  nubeDisponible = false;
  return { snapshot: leerCacheLocal(), enNube: false };
}

async function ejecutarAccionRemota<T>(
  payload: Record<string, unknown>,
  fallbackLocal: (db: DatabaseSnapshot) => { nextDb: DatabaseSnapshot; resultado: T }
): Promise<{ snapshot: DatabaseSnapshot; resultado: T; enNube: boolean }> {
  try {
    const resp = await fetch(apiUrl('/api/datos'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (resp.ok) {
      const data = (await resp.json()) as {
        snapshot: DatabaseSnapshot;
        resultado: T;
      };
      if (esSnapshotValido(data.snapshot)) {
        nubeDisponible = true;
        guardarCacheLocal(data.snapshot);
        return {
          snapshot: data.snapshot,
          resultado: data.resultado,
          enNube: true,
        };
      }
    }
  } catch {
    // Si falla la red, aplicamos localmente para no bloquear el trabajo en obra
  }

  nubeDisponible = false;
  const dbActual = leerCacheLocal();
  const { nextDb, resultado } = fallbackLocal(dbActual);
  const conMarca: DatabaseSnapshot = {
    ...nextDb,
    updated_at: new Date().toISOString(),
  };
  guardarCacheLocal(conMarca);
  return { snapshot: conMarca, resultado, enNube: false };
}

/**
 * Comprime una imagen (dataURL o File) para mantenerla ágil (<1.2 MB) antes de subirla a la nube.
 */
async function optimizarImagenDataUrl(
  dataUrl: string,
  maxLado: number,
  mimeDestino: 'image/webp' | 'image/jpeg',
  calidad: number
): Promise<{ mimeType: string; base64: string; dataUrl: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const escala = Math.min(1, maxLado / Math.max(w, h, 1));
      const tw = Math.max(1, Math.round(w * escala));
      const th = Math.max(1, Math.round(h * escala));

      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const [, b64 = ''] = dataUrl.split(',');
        resolve({ mimeType: mimeDestino, base64: b64, dataUrl });
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(img, 0, 0, tw, th);

      let outUrl = canvas.toDataURL(mimeDestino, calidad);
      if (mimeDestino === 'image/webp' && !outUrl.startsWith('data:image/webp')) {
        outUrl = canvas.toDataURL('image/jpeg', calidad);
      }
      const match = outUrl.match(/^data:([^;]+);base64,(.+)$/);
      resolve({
        mimeType: match?.[1] || mimeDestino,
        base64: match?.[2] || '',
        dataUrl: outUrl,
      });
    };
    img.onerror = () => {
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      resolve({
        mimeType: match?.[1] || mimeDestino,
        base64: match?.[2] || '',
        dataUrl,
      });
    };
    img.src = dataUrl;
  });
}

/**
 * Sube una imagen de plano o foto de obra a la nube (/api/archivos/subir) y devuelve su URL pública.
 * Si el archivo ya es una URL http/https o ruta relativa, lo devuelve sin re-subir.
 */
export async function subirArchivoImagen(
  carpeta: 'planos' | 'fotos',
  nombre: string,
  dataUrlOrUrl: string
): Promise<string> {
  if (!dataUrlOrUrl.startsWith('data:')) {
    return dataUrlOrUrl;
  }

  let mimeType = 'image/png';
  let base64 = '';
  let fallbackUrl = dataUrlOrUrl;

  const matchOriginal = dataUrlOrUrl.match(/^data:([^;]+);base64,(.+)$/);

  // Para planos CAD: si el archivo original (PNG sin pérdida o imagen HD) pesa menos de ~2.7 MB,
  // lo subimos tal cual SIN volver a recomprimir ni achicar píxeles.
  if (
    carpeta === 'planos' &&
    matchOriginal &&
    matchOriginal[2].length <= 3_600_000
  ) {
    mimeType = matchOriginal[1];
    base64 = matchOriginal[2];
  } else {
    const maxLado = carpeta === 'planos' ? 3600 : 1280;
    const mimeDestino = carpeta === 'planos' ? 'image/webp' : 'image/jpeg';
    const calidad = carpeta === 'planos' ? 0.94 : 0.8;

    const optimizada = await optimizarImagenDataUrl(
      dataUrlOrUrl,
      maxLado,
      mimeDestino,
      calidad
    );
    mimeType = optimizada.mimeType;
    base64 = optimizada.base64;
    fallbackUrl = optimizada.dataUrl;
  }

  if (!base64) return dataUrlOrUrl;

  try {
    const resp = await fetch(apiUrl('/api/archivos/subir'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        carpeta,
        nombre,
        mimeType,
        dataBase64: base64,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { url?: string };
      if (data.url) return data.url;
    }
  } catch {
    // Fallback al dataUrl si el endpoint no responde
  }

  return fallbackUrl;
}

export async function upsertRegistroObra(
  obraId: string,
  piloteId: string,
  input: RegistroObraInput
): Promise<{ snapshot: DatabaseSnapshot; registro: RegistroObra }> {
  let fotoUrlFinal = input.foto_url;
  if (fotoUrlFinal && fotoUrlFinal.startsWith('data:')) {
    fotoUrlFinal = await subirArchivoImagen(
      'fotos',
      input.foto_nombre || `foto-${piloteId}.jpg`,
      fotoUrlFinal
    );
  }

  const inputFinal: RegistroObraInput = {
    ...input,
    foto_url: fotoUrlFinal,
  };

  const res = await ejecutarAccionRemota<RegistroObra>(
    { tipo: 'upsert_registro', obraId, piloteId, input: inputFinal },
    (db) => {
      const ahora = new Date().toISOString();
      const idx = db.registros_obra.findIndex((r) => r.pilote_id === piloteId);
      const actualizado: RegistroObra = {
        id: idx >= 0 ? db.registros_obra[idx].id : `reg-${piloteId}-${Date.now()}`,
        pilote_id: piloteId,
        obra_id: obraId,
        estado: inputFinal.estado,
        profundidad_real_m: inputFinal.profundidad_real_m,
        diametro_fuste_real_m: inputFinal.diametro_fuste_real_m,
        campana_realizada: inputFinal.campana_realizada,
        diametro_campana_real_m: inputFinal.diametro_campana_real_m,
        hormigon_m3: inputFinal.hormigon_m3,
        operario: inputFinal.operario.trim(),
        observaciones: inputFinal.observaciones.trim(),
        foto_url: inputFinal.foto_url,
        foto_nombre: inputFinal.foto_nombre,
        actualizado_en: ahora,
      };
      const nuevos = [...db.registros_obra];
      if (idx >= 0) nuevos[idx] = actualizado;
      else nuevos.push(actualizado);
      return {
        nextDb: { ...db, registros_obra: nuevos },
        resultado: actualizado,
      };
    }
  );

  return { snapshot: res.snapshot, registro: res.resultado };
}

export async function crearNuevaObra(
  input: NuevaObraInput
): Promise<{ snapshot: DatabaseSnapshot; obra: Obra }> {
  const res = await ejecutarAccionRemota<Obra>(
    { tipo: 'crear_obra', input },
    (db) => {
      const ahora = new Date().toISOString();
      const id = `obra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nuevaObra: Obra = {
        id,
        codigo_obra:
          input.codigo_obra?.trim().toUpperCase() ||
          `OBR-${String(db.obras.length + 1).padStart(3, '0')}`,
        nombre: input.nombre.trim(),
        ubicacion: input.ubicacion.trim() || 'Córdoba, Argentina',
        cliente: input.cliente.trim() || 'Cliente particular',
        contratista: input.contratista?.trim() || 'Fundaciones Centro S.R.L.',
        fecha_inicio: ahora.slice(0, 10),
        activa: true,
        archivada_en: null,
      };
      return {
        nextDb: { ...db, obras: [nuevaObra, ...db.obras] },
        resultado: nuevaObra,
      };
    }
  );
  return { snapshot: res.snapshot, obra: res.resultado };
}

export async function archivarObra(
  obraId: string
): Promise<{ snapshot: DatabaseSnapshot }> {
  const res = await ejecutarAccionRemota(
    { tipo: 'archivar_obra', obraId },
    (db) => ({
      nextDb: {
        ...db,
        obras: db.obras.map((o) =>
          o.id === obraId
            ? { ...o, activa: false, archivada_en: new Date().toISOString() }
            : o
        ),
      },
      resultado: null,
    })
  );
  return { snapshot: res.snapshot };
}

export async function reactivarObra(
  obraId: string
): Promise<{ snapshot: DatabaseSnapshot }> {
  const res = await ejecutarAccionRemota(
    { tipo: 'reactivar_obra', obraId },
    (db) => ({
      nextDb: {
        ...db,
        obras: db.obras.map((o) =>
          o.id === obraId ? { ...o, activa: true, archivada_en: null } : o
        ),
      },
      resultado: null,
    })
  );
  return { snapshot: res.snapshot };
}

export async function eliminarObraDefinitivamente(
  obraId: string
): Promise<{ snapshot: DatabaseSnapshot }> {
  const res = await ejecutarAccionRemota(
    { tipo: 'eliminar_obra', obraId },
    (db) => ({
      nextDb: {
        ...db,
        obras: db.obras.filter((o) => o.id !== obraId),
        planos: db.planos.filter((p) => p.obra_id !== obraId),
        pilotes: db.pilotes.filter((p) => p.obra_id !== obraId),
        registros_obra: db.registros_obra.filter((r) => r.obra_id !== obraId),
      },
      resultado: null,
    })
  );
  return { snapshot: res.snapshot };
}

export async function crearPiloteManual(
  obraId: string,
  planoId: string,
  input: NuevoPiloteInput
): Promise<{ snapshot: DatabaseSnapshot; pilote: PiloteConRegistro }> {
  const res = await ejecutarAccionRemota<PiloteConRegistro>(
    { tipo: 'crear_pilote', obraId, planoId, input },
    (db) => {
      const id = `pil-${obraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nuevoPilote: Pilote = {
        id,
        obra_id: obraId,
        plano_id: planoId,
        codigo: input.codigo.trim().toUpperCase(),
        eje_x: input.eje_x,
        eje_y: input.eje_y,
        pos_x: Number(input.pos_x.toFixed(2)),
        pos_y: Number(input.pos_y.toFixed(2)),
        diametro_proyecto_m: input.diametro_proyecto_m,
        tiene_campana: input.tiene_campana,
        diametro_campana_proyecto_m: input.tiene_campana
          ? input.diametro_campana_proyecto_m
          : null,
        profundidad_teorica_m: input.profundidad_teorica_m,
      };
      const nuevoRegistro: RegistroObra = {
        id: `reg-${id}`,
        pilote_id: id,
        obra_id: obraId,
        estado: 'pendiente',
        profundidad_real_m: null,
        diametro_fuste_real_m: null,
        diametro_campana_real_m: null,
        hormigon_m3: null,
        operario: '',
        observaciones: '',
        foto_url: null,
        foto_nombre: null,
        actualizado_en: null,
      };
      return {
        nextDb: {
          ...db,
          pilotes: [...db.pilotes, nuevoPilote],
          registros_obra: [...db.registros_obra, nuevoRegistro],
        },
        resultado: { ...nuevoPilote, registro: nuevoRegistro },
      };
    }
  );
  return { snapshot: res.snapshot, pilote: res.resultado };
}

export async function aplicarNuevoPlanoConPilotes(
  obraId: string,
  planoNuevo: Omit<Plano, 'id' | 'obra_id' | 'actualizado_en'>,
  pilotesDetectados: NuevoPiloteInput[]
): Promise<{
  snapshot: DatabaseSnapshot;
  plano: Plano;
  pilotes: PiloteConRegistro[];
}> {
  let archivoUrlFinal = planoNuevo.archivo_url;
  if (archivoUrlFinal && archivoUrlFinal.startsWith('data:')) {
    archivoUrlFinal = await subirArchivoImagen(
      'planos',
      planoNuevo.archivo_nombre || `${planoNuevo.nombre}.webp`,
      archivoUrlFinal
    );
  }

  const planoListo: Omit<Plano, 'id' | 'obra_id' | 'actualizado_en'> = {
    ...planoNuevo,
    archivo_url: archivoUrlFinal,
  };

  const res = await ejecutarAccionRemota<{
    plano: Plano;
    pilotes: PiloteConRegistro[];
  }>(
    {
      tipo: 'aplicar_plano',
      obraId,
      planoNuevo: planoListo,
      pilotesDetectados,
    },
    (db) => {
      const ahora = new Date().toISOString();
      const planoId = `plano-${obraId}-${Date.now()}`;
      const plano: Plano = {
        ...planoListo,
        id: planoId,
        obra_id: obraId,
        actualizado_en: ahora,
      };
      const pilotesOtrasObras = db.pilotes.filter((p) => p.obra_id !== obraId);
      const registrosOtrasObras = db.registros_obra.filter(
        (r) => r.obra_id !== obraId
      );
      const nuevosPilotes: Pilote[] = [];
      const nuevosRegistros: RegistroObra[] = [];
      const baseTs = Date.now();
      pilotesDetectados.forEach((item, index) => {
        const pid = `pil-ia-${baseTs}-${index}`;
        nuevosPilotes.push({
          id: pid,
          obra_id: obraId,
          plano_id: planoId,
          codigo: item.codigo.trim().toUpperCase(),
          eje_x: item.eje_x,
          eje_y: item.eje_y,
          pos_x: Number(item.pos_x.toFixed(2)),
          pos_y: Number(item.pos_y.toFixed(2)),
          diametro_proyecto_m: item.diametro_proyecto_m,
          tiene_campana: item.tiene_campana,
          diametro_campana_proyecto_m: item.tiene_campana
            ? item.diametro_campana_proyecto_m
            : null,
          profundidad_teorica_m: item.profundidad_teorica_m,
        });
        nuevosRegistros.push({
          id: `reg-${pid}`,
          pilote_id: pid,
          obra_id: obraId,
          estado: 'pendiente',
          profundidad_real_m: null,
          diametro_fuste_real_m: null,
          diametro_campana_real_m: null,
          hormigon_m3: null,
          operario: '',
          observaciones: '',
          foto_url: null,
          foto_nombre: null,
          actualizado_en: null,
        });
      });

      return {
        nextDb: {
          ...db,
          planos: [...db.planos, plano],
          pilotes: [...pilotesOtrasObras, ...nuevosPilotes],
          registros_obra: [...registrosOtrasObras, ...nuevosRegistros],
        },
        resultado: {
          plano,
          pilotes: nuevosPilotes.map((p, idx) => ({
            ...p,
            registro: nuevosRegistros[idx],
          })),
        },
      };
    }
  );

  return {
    snapshot: res.snapshot,
    plano: res.resultado.plano,
    pilotes: res.resultado.pilotes,
  };
}

export async function actualizarRotacionPlano(
  planoId: string,
  rotacion: RotacionPlano
): Promise<{ snapshot: DatabaseSnapshot }> {
  const res = await ejecutarAccionRemota(
    { tipo: 'actualizar_rotacion', planoId, rotacion },
    (db) => ({
      nextDb: {
        ...db,
        planos: db.planos.map((pl) =>
          pl.id === planoId ? { ...pl, rotacion_grados: rotacion } : pl
        ),
      },
      resultado: null,
    })
  );
  return { snapshot: res.snapshot };
}

export async function actualizarCoordenadasPilotes(
  actualizaciones: Array<{ id: string; pos_x: number; pos_y: number }>
): Promise<{ snapshot: DatabaseSnapshot }> {
  const res = await ejecutarAccionRemota(
    { tipo: 'actualizar_coordenadas', actualizaciones },
    (db) => {
      const mapa = new Map(actualizaciones.map((u) => [u.id, u]));
      return {
        nextDb: {
          ...db,
          pilotes: db.pilotes.map((p) => {
            const upd = mapa.get(p.id);
            if (!upd) return p;
            return {
              ...p,
              pos_x: Number(upd.pos_x.toFixed(2)),
              pos_y: Number(upd.pos_y.toFixed(2)),
            };
          }),
        },
        resultado: null,
      };
    }
  );
  return { snapshot: res.snapshot };
}

export async function reiniciarDatosDemo(): Promise<{
  snapshot: DatabaseSnapshot;
}> {
  const inicial: DatabaseSnapshot = {
    ...crearMockDatabaseInicial(),
    updated_at: new Date().toISOString(),
  };
  const res = await ejecutarAccionRemota(
    { tipo: 'reiniciar_demo', snapshot: inicial },
    () => ({ nextDb: inicial, resultado: null })
  );
  return { snapshot: res.snapshot };
}
