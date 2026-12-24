import { get, put } from '@vercel/blob';

const STATE_PATHNAME = 'db/pilotar-state.json';

interface Obra {
  id: string;
  codigo_obra: string;
  nombre: string;
  ubicacion: string;
  cliente: string;
  contratista: string;
  fecha_inicio: string;
  activa: boolean;
  archivada_en?: string | null;
}

interface Plano {
  id: string;
  obra_id: string;
  nombre: string;
  version: string;
  tipo_fuente: 'svg_demo' | 'imagen' | 'pdf_renderizado' | 'pdf_simulado';
  svg_template?: 'torre_sur' | 'nave_industrial';
  archivo_url?: string;
  archivo_nombre?: string;
  aspect_ratio: number;
  rotacion_grados?: 0 | 90 | 180 | 270;
  actualizado_en: string;
}

interface Pilote {
  id: string;
  obra_id: string;
  plano_id: string;
  codigo: string;
  eje_x: string;
  eje_y: string;
  pos_x: number;
  pos_y: number;
  diametro_proyecto_m: number;
  tiene_campana: boolean;
  diametro_campana_proyecto_m: number | null;
  profundidad_teorica_m: number;
}

interface RegistroObra {
  id: string;
  pilote_id: string;
  obra_id: string;
  estado: 'pendiente' | 'en_proceso' | 'terminado' | 'observado';
  profundidad_real_m: number | null;
  diametro_fuste_real_m: number | null;
  campana_realizada?: boolean | null;
  diametro_campana_real_m: number | null;
  hormigon_m3: number | null;
  operario: string;
  observaciones: string;
  foto_url: string | null;
  foto_nombre: string | null;
  actualizado_en: string | null;
}

interface DatabaseSnapshot {
  obras: Obra[];
  planos: Plano[];
  pilotes: Pilote[];
  registros_obra: RegistroObra[];
  updated_at?: string;
}

interface AccionBody {
  tipo: string;
  obraId?: string;
  piloteId?: string;
  planoId?: string;
  rotacion?: 0 | 90 | 180 | 270;
  snapshot?: DatabaseSnapshot;
  input?: Record<string, unknown>;
  planoNuevo?: Omit<Plano, 'id' | 'obra_id' | 'actualizado_en'>;
  pilotesDetectados?: Array<Record<string, unknown>>;
  actualizaciones?: Array<{ id: string; pos_x: number; pos_y: number }>;
}

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: NO_CACHE_HEADERS });
}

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

async function leerEstadoBlob(): Promise<DatabaseSnapshot | null> {
  try {
    const res = await get(STATE_PATHNAME, {
      access: 'public',
      useCache: false,
    });
    if (!res || res.statusCode !== 200 || !res.stream) {
      return null;
    }
    const parsed = (await new Response(res.stream).json()) as unknown;
    return esSnapshotValido(parsed) ? parsed : null;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'BlobNotFoundError' || msg.includes('404')) {
      return null;
    }
    throw err;
  }
}

async function guardarEstadoBlob(snapshot: DatabaseSnapshot): Promise<DatabaseSnapshot> {
  const conMarca: DatabaseSnapshot = {
    ...snapshot,
    updated_at: new Date().toISOString(),
  };
  await put(STATE_PATHNAME, JSON.stringify(conMarca), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 60,
  });
  return conMarca;
}

function generarCodigoObra(nombre: string, cantidadActual: number): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .toUpperCase();
  const iniciales = limpio
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.slice(0, 2))
    .join('')
    .slice(0, 4);
  const num = String(cantidadActual + 1).padStart(3, '0');
  return `OBR-${iniciales || 'NUE'}-${num}`;
}

function aplicarAccion(
  db: DatabaseSnapshot,
  accion: AccionBody
): { nextDb: DatabaseSnapshot; resultado: unknown } {
  const ahora = new Date().toISOString();

  switch (accion.tipo) {
    case 'upsert_registro': {
      const obraId = String(accion.obraId || '');
      const piloteId = String(accion.piloteId || '');
      const inp = accion.input || {};
      const idx = db.registros_obra.findIndex((r) => r.pilote_id === piloteId);
      const actualizado: RegistroObra = {
        id: idx >= 0 ? db.registros_obra[idx].id : `reg-${piloteId}-${Date.now()}`,
        pilote_id: piloteId,
        obra_id: obraId,
        estado: (inp.estado as RegistroObra['estado']) || 'pendiente',
        profundidad_real_m:
          typeof inp.profundidad_real_m === 'number' ? inp.profundidad_real_m : null,
        diametro_fuste_real_m:
          typeof inp.diametro_fuste_real_m === 'number'
            ? inp.diametro_fuste_real_m
            : null,
        campana_realizada:
          typeof inp.campana_realizada === 'boolean' ? inp.campana_realizada : null,
        diametro_campana_real_m:
          typeof inp.diametro_campana_real_m === 'number'
            ? inp.diametro_campana_real_m
            : null,
        hormigon_m3: typeof inp.hormigon_m3 === 'number' ? inp.hormigon_m3 : null,
        operario: String(inp.operario || '').trim(),
        observaciones: String(inp.observaciones || '').trim(),
        foto_url: typeof inp.foto_url === 'string' ? inp.foto_url : null,
        foto_nombre: typeof inp.foto_nombre === 'string' ? inp.foto_nombre : null,
        actualizado_en: ahora,
      };
      const registros = [...db.registros_obra];
      if (idx >= 0) registros[idx] = actualizado;
      else registros.push(actualizado);
      return {
        nextDb: { ...db, registros_obra: registros },
        resultado: actualizado,
      };
    }

    case 'crear_obra': {
      const inp = accion.input || {};
      const nombre = String(inp.nombre || '').trim();
      if (!nombre) throw new Error('El nombre de la obra es obligatorio.');
      const id = `obra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const codigoIngresado = String(inp.codigo_obra || '').trim().toUpperCase();
      const nuevaObra: Obra = {
        id,
        codigo_obra: codigoIngresado || generarCodigoObra(nombre, db.obras.length),
        nombre,
        ubicacion: String(inp.ubicacion || '').trim() || 'Córdoba, Argentina',
        cliente: String(inp.cliente || '').trim() || 'Cliente particular',
        contratista:
          String(inp.contratista || '').trim() || 'Fundaciones Centro S.R.L.',
        fecha_inicio: ahora.slice(0, 10),
        activa: true,
        archivada_en: null,
      };
      return {
        nextDb: { ...db, obras: [nuevaObra, ...db.obras] },
        resultado: nuevaObra,
      };
    }

    case 'archivar_obra': {
      const obraId = String(accion.obraId || '');
      let actualizada: Obra | null = null;
      const obras = db.obras.map((o) => {
        if (o.id !== obraId) return o;
        actualizada = { ...o, activa: false, archivada_en: ahora };
        return actualizada;
      });
      return { nextDb: { ...db, obras }, resultado: actualizada };
    }

    case 'reactivar_obra': {
      const obraId = String(accion.obraId || '');
      let actualizada: Obra | null = null;
      const obras = db.obras.map((o) => {
        if (o.id !== obraId) return o;
        actualizada = { ...o, activa: true, archivada_en: null };
        return actualizada;
      });
      return { nextDb: { ...db, obras }, resultado: actualizada };
    }

    case 'eliminar_obra': {
      const obraId = String(accion.obraId || '');
      return {
        nextDb: {
          ...db,
          obras: db.obras.filter((o) => o.id !== obraId),
          planos: db.planos.filter((p) => p.obra_id !== obraId),
          pilotes: db.pilotes.filter((p) => p.obra_id !== obraId),
          registros_obra: db.registros_obra.filter((r) => r.obra_id !== obraId),
        },
        resultado: { eliminada: obraId },
      };
    }

    case 'crear_pilote': {
      const obraId = String(accion.obraId || '');
      const planoId = String(accion.planoId || '');
      const inp = accion.input || {};
      const id = `pil-${obraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const tieneCampana = Boolean(inp.tiene_campana);
      const nuevoPilote: Pilote = {
        id,
        obra_id: obraId,
        plano_id: planoId,
        codigo: String(inp.codigo || 'P1').trim().toUpperCase(),
        eje_x: String(inp.eje_x || 'A'),
        eje_y: String(inp.eje_y || '1'),
        pos_x: Number(Number(inp.pos_x ?? 50).toFixed(2)),
        pos_y: Number(Number(inp.pos_y ?? 50).toFixed(2)),
        diametro_proyecto_m: Number(inp.diametro_proyecto_m ?? 0.5),
        tiene_campana: tieneCampana,
        diametro_campana_proyecto_m: tieneCampana
          ? typeof inp.diametro_campana_proyecto_m === 'number'
            ? inp.diametro_campana_proyecto_m
            : null
          : null,
        profundidad_teorica_m: Number(inp.profundidad_teorica_m ?? 9),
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

    case 'aplicar_plano': {
      const obraId = String(accion.obraId || '');
      const planoNuevo = accion.planoNuevo;
      const detectados = Array.isArray(accion.pilotesDetectados)
        ? accion.pilotesDetectados
        : [];
      if (!planoNuevo) throw new Error('Faltan datos del plano nuevo.');
      const planoId = `plano-${obraId}-${Date.now()}`;
      const plano: Plano = {
        ...planoNuevo,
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
      detectados.forEach((item, index) => {
        const pid = `pil-ia-${baseTs}-${index}`;
        const tieneCampana = Boolean(item.tiene_campana);
        nuevosPilotes.push({
          id: pid,
          obra_id: obraId,
          plano_id: planoId,
          codigo: String(item.codigo || `P${index + 1}`).trim().toUpperCase(),
          eje_x: String(item.eje_x || 'P'),
          eje_y: String(item.eje_y || String(index + 1)),
          pos_x: Number(Number(item.pos_x ?? 50).toFixed(2)),
          pos_y: Number(Number(item.pos_y ?? 50).toFixed(2)),
          diametro_proyecto_m: Number(item.diametro_proyecto_m ?? 0.5),
          tiene_campana: tieneCampana,
          diametro_campana_proyecto_m: tieneCampana
            ? typeof item.diametro_campana_proyecto_m === 'number'
              ? item.diametro_campana_proyecto_m
              : null
            : null,
          profundidad_teorica_m: Number(item.profundidad_teorica_m ?? 9),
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

    case 'actualizar_rotacion': {
      const planoId = String(accion.planoId || '');
      const rotacion = accion.rotacion ?? 0;
      let actualizado: Plano | null = null;
      const planos = db.planos.map((pl) => {
        if (pl.id !== planoId) return pl;
        actualizado = { ...pl, rotacion_grados: rotacion };
        return actualizado;
      });
      return { nextDb: { ...db, planos }, resultado: actualizado };
    }

    case 'actualizar_coordenadas': {
      const lista = Array.isArray(accion.actualizaciones)
        ? accion.actualizaciones
        : [];
      const mapa = new Map(lista.map((u) => [u.id, u]));
      const pilotes = db.pilotes.map((p) => {
        const upd = mapa.get(p.id);
        if (!upd) return p;
        return {
          ...p,
          pos_x: Number(upd.pos_x.toFixed(2)),
          pos_y: Number(upd.pos_y.toFixed(2)),
        };
      });
      return { nextDb: { ...db, pilotes }, resultado: { ok: true } };
    }

    default:
      throw new Error(`Acción desconocida: ${accion.tipo}`);
  }
}

export async function GET(): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json(
      {
        error: 'Almacenamiento en la nube no configurado (falta BLOB_READ_WRITE_TOKEN).',
      },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const snapshot = await leerEstadoBlob();
    return Response.json(
      { snapshot, synced: true },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo leer el estado sincronizado.',
      },
      { status: 502, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json(
      {
        error: 'Almacenamiento en la nube no configurado (falta BLOB_READ_WRITE_TOKEN).',
      },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  let body: AccionBody;
  try {
    body = (await request.json()) as AccionBody;
  } catch {
    return Response.json(
      { error: 'Cuerpo JSON inválido.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const actual = await leerEstadoBlob();

    if (body.tipo === 'inicializar_si_vacio') {
      if (actual) {
        return Response.json(
          { snapshot: actual, resultado: { initialized: false } },
          { status: 200, headers: NO_CACHE_HEADERS }
        );
      }
      if (!esSnapshotValido(body.snapshot)) {
        return Response.json(
          { error: 'Snapshot inicial inválido.' },
          { status: 400, headers: NO_CACHE_HEADERS }
        );
      }
      const guardado = await guardarEstadoBlob(body.snapshot);
      return Response.json(
        { snapshot: guardado, resultado: { initialized: true } },
        { status: 200, headers: NO_CACHE_HEADERS }
      );
    }

    if (body.tipo === 'reiniciar_demo') {
      if (!esSnapshotValido(body.snapshot)) {
        return Response.json(
          { error: 'Snapshot demo inválido.' },
          { status: 400, headers: NO_CACHE_HEADERS }
        );
      }
      const guardado = await guardarEstadoBlob(body.snapshot);
      return Response.json(
        { snapshot: guardado, resultado: { reset: true } },
        { status: 200, headers: NO_CACHE_HEADERS }
      );
    }

    const base: DatabaseSnapshot = actual ?? {
      obras: [],
      planos: [],
      pilotes: [],
      registros_obra: [],
    };

    const { nextDb, resultado } = aplicarAccion(base, body);
    const guardado = await guardarEstadoBlob(nextDb);

    return Response.json(
      { snapshot: guardado, resultado },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo guardar el cambio en la nube.',
      },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
