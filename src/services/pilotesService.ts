import {
  crearMockDatabaseInicial,
  type MockDatabaseSnapshot,
} from '../data/mockData';
import type {
  NuevoPiloteInput,
  Obra,
  Pilote,
  PiloteConRegistro,
  Plano,
  RegistroObra,
  RegistroObraInput,
} from '../types/database';

const STORAGE_KEY = 'pilotar_control_pilotes_db_v3';

/**
 * Capa de acceso a datos desacoplada de la UI.
 *
 * Para migrar a Supabase:
 * 1. Instalar `@supabase/supabase-js` y crear `src/lib/supabase.ts`.
 * 2. Reemplazar cada función de este servicio por consultas directas a:
 *    - `supabase.from('obras').select('*').eq('activa', true)`
 *    - `supabase.from('planos').select('*').eq('obra_id', obraId).order('actualizado_en', { ascending: false }).limit(1)`
 *    - `supabase.from('pilotes').select('*, registros_obra(*)').eq('obra_id', obraId)`
 *    - `supabase.from('registros_obra').upsert(...)`
 * 3. Opcional: suscribirse a `supabase.channel('registros_obra')` para actualizaciones live entre obra y oficina.
 */

let memoryCache: MockDatabaseSnapshot | null = null;

function leerSnapshot(): MockDatabaseSnapshot {
  if (memoryCache) return memoryCache;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDatabaseSnapshot;
      if (
        Array.isArray(parsed.obras) &&
        Array.isArray(parsed.planos) &&
        Array.isArray(parsed.pilotes) &&
        Array.isArray(parsed.registros_obra)
      ) {
        memoryCache = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback limpio a mock inicial si localStorage no está disponible
  }

  const inicial = crearMockDatabaseInicial();
  memoryCache = inicial;
  guardarSnapshot(inicial);
  return inicial;
}

function guardarSnapshot(snapshot: MockDatabaseSnapshot): void {
  memoryCache = snapshot;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Si se excede cuota por fotos grandes en base64, mantenemos el estado en memoria
  }
}

export async function fetchObras(): Promise<Obra[]> {
  // Supabase: const { data } = await supabase.from('obras').select('*').eq('activa', true);
  const db = leerSnapshot();
  return db.obras.filter((o) => o.activa);
}

export async function fetchPlanoActivo(obraId: string): Promise<Plano | null> {
  // Supabase: const { data } = await supabase.from('planos').select('*').eq('obra_id', obraId).order('actualizado_en', { ascending: false }).limit(1).single();
  const db = leerSnapshot();
  const planosObra = db.planos.filter((p) => p.obra_id === obraId);
  if (planosObra.length === 0) return null;
  return planosObra[planosObra.length - 1];
}

export async function fetchPilotesConRegistro(
  obraId: string
): Promise<PiloteConRegistro[]> {
  // Supabase: const { data } = await supabase.from('pilotes').select('*, registro:registros_obra(*)').eq('obra_id', obraId);
  const db = leerSnapshot();
  const registroPorPilote = new Map<string, RegistroObra>();
  for (const reg of db.registros_obra) {
    if (reg.obra_id === obraId) {
      registroPorPilote.set(reg.pilote_id, reg);
    }
  }

  return db.pilotes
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
}

export async function upsertRegistroObra(
  obraId: string,
  piloteId: string,
  input: RegistroObraInput
): Promise<RegistroObra> {
  // Supabase: const { data } = await supabase.from('registros_obra').upsert({ obra_id: obraId, pilote_id: piloteId, ...input, actualizado_en: new Date().toISOString() }, { onConflict: 'pilote_id' }).select().single();
  const db = leerSnapshot();
  const ahora = new Date().toISOString();
  const idx = db.registros_obra.findIndex((r) => r.pilote_id === piloteId);

  const actualizado: RegistroObra = {
    id: idx >= 0 ? db.registros_obra[idx].id : `reg-${piloteId}-${Date.now()}`,
    pilote_id: piloteId,
    obra_id: obraId,
    estado: input.estado,
    profundidad_real_m: input.profundidad_real_m,
    diametro_fuste_real_m: input.diametro_fuste_real_m,
    campana_realizada: input.campana_realizada,
    diametro_campana_real_m: input.diametro_campana_real_m,
    hormigon_m3: input.hormigon_m3,
    operario: input.operario.trim(),
    observaciones: input.observaciones.trim(),
    foto_url: input.foto_url,
    foto_nombre: input.foto_nombre,
    actualizado_en: ahora,
  };

  const nuevosRegistros = [...db.registros_obra];
  if (idx >= 0) {
    nuevosRegistros[idx] = actualizado;
  } else {
    nuevosRegistros.push(actualizado);
  }

  guardarSnapshot({ ...db, registros_obra: nuevosRegistros });
  return actualizado;
}

export async function crearPiloteManual(
  obraId: string,
  planoId: string,
  input: NuevoPiloteInput
): Promise<PiloteConRegistro> {
  // Supabase: await supabase.from('pilotes').insert({ obra_id: obraId, plano_id: planoId, ...input })
  const db = leerSnapshot();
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

  guardarSnapshot({
    ...db,
    pilotes: [...db.pilotes, nuevoPilote],
    registros_obra: [...db.registros_obra, nuevoRegistro],
  });

  return { ...nuevoPilote, registro: nuevoRegistro };
}

export async function aplicarNuevoPlanoConPilotes(
  obraId: string,
  planoNuevo: Omit<Plano, 'id' | 'obra_id' | 'actualizado_en'>,
  pilotesDetectados: NuevoPiloteInput[]
): Promise<{ plano: Plano; pilotes: PiloteConRegistro[] }> {
  // Supabase: insertar plano en `planos`, reemplazar/insertar pilotes en `pilotes` y crear registros iniciales en `registros_obra`
  const db = leerSnapshot();
  const ahora = new Date().toISOString();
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

  pilotesDetectados.forEach((item, index) => {
    const pid = `pil-ia-${Date.now()}-${index}`;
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

  guardarSnapshot({
    ...db,
    planos: [...db.planos, plano],
    pilotes: [...pilotesOtrasObras, ...nuevosPilotes],
    registros_obra: [...registrosOtrasObras, ...nuevosRegistros],
  });

  return {
    plano,
    pilotes: nuevosPilotes.map((p, idx) => ({
      ...p,
      registro: nuevosRegistros[idx],
    })),
  };
}

export async function actualizarRotacionPlano(
  planoId: string,
  rotacion: 0 | 90 | 180 | 270
): Promise<Plano | null> {
  // Supabase: await supabase.from('planos').update({ rotacion_grados: rotacion }).eq('id', planoId)
  const db = leerSnapshot();
  let actualizado: Plano | null = null;
  const planosActualizados = db.planos.map((pl) => {
    if (pl.id === planoId) {
      actualizado = { ...pl, rotacion_grados: rotacion };
      return actualizado;
    }
    return pl;
  });
  guardarSnapshot({ ...db, planos: planosActualizados });
  return actualizado;
}

export async function actualizarCoordenadasPilotes(
  actualizaciones: Array<{ id: string; pos_x: number; pos_y: number }>
): Promise<void> {
  // Supabase: upsert / update pos_x, pos_y en tabla `pilotes`
  if (actualizaciones.length === 0) return;
  const db = leerSnapshot();
  const mapa = new Map(actualizaciones.map((u) => [u.id, u]));
  const pilotesActualizados = db.pilotes.map((p) => {
    const upd = mapa.get(p.id);
    if (!upd) return p;
    return {
      ...p,
      pos_x: Number(upd.pos_x.toFixed(2)),
      pos_y: Number(upd.pos_y.toFixed(2)),
    };
  });
  guardarSnapshot({ ...db, pilotes: pilotesActualizados });
}

export async function reiniciarDatosDemo(): Promise<void> {
  const inicial = crearMockDatabaseInicial();
  guardarSnapshot(inicial);
}
