import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

interface ScanRequestBody {
  mimeType?: string;
  dataBase64?: string;
  archivoNombre?: string;
}

interface DetectedPileRaw {
  codigo?: string;
  eje_x?: string;
  eje_y?: string;
  box_2d?: [number, number, number, number];
  x_norm?: number;
  y_norm?: number;
  pos_x?: number;
  pos_y?: number;
  diametro_proyecto_m?: number;
  tiene_campana?: boolean;
  diametro_campana_proyecto_m?: number | null;
  profundidad_teorica_m?: number;
}

interface NormalizedPile {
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

interface ScanJobState {
  id: string;
  status: 'pending' | 'done' | 'error';
  paso: string;
  progreso: number;
  resultado?: {
    modelo: string;
    resumen: string;
    pilotes: NormalizedPile[];
  };
  error?: string;
  createdAt: number;
}

const MAX_BODY_BYTES = 18 * 1024 * 1024;
const JOB_TTL_MS = 10 * 60 * 1000;

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('El archivo supera el tamaño máximo permitido (18 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw) as T);
      } catch {
        reject(new Error('Cuerpo JSON inválido.'));
      }
    });

    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const PROMPT_ESCANEO_PLANO = [
  'Sos un ingeniero civil estructural experto en lectura de planos técnicos AutoCAD de replanteo de fundaciones, pozos romanos y pilotes en Argentina.',
  'Analizá la imagen real del plano adjunto y detectá TODOS los pilotes / pozos de fundación dibujados en la planta. Revisá toda la lámina de izquierda a derecha y de arriba a abajo para no omitir ningún pozo en los bordes ni en columnas extremas.',
  'REGLA CRÍTICA DE PRECISIÓN: la caja delimitadora `box_2d` ([ymin, xmin, ymax, xmax] en escala entera 0 a 1000) debe encerrar EXCLUSIVAMENTE el símbolo circular / cruz / cabezal del pozo en sí (NO la etiqueta de texto desplazada ni líneas de cota), para que su centro geométrico caiga exactamente sobre el centro del pozo.',
  'Para cada pozo o pilote devolvé:',
  '- codigo: etiqueta CORTA y concisa (máx 4 caracteres), por ejemplo "P1", "P5", "P14", "PG", "A1", "B2". Si el plano dice "POZ1", "POZO 14" o "PILOTE 5", abreviá SIEMPRE a "P1", "P14", "P5".',
  '- eje_x: letra o referencia del eje horizontal/columna si existe (ej: "A", "B", o "P").',
  '- eje_y: número o referencia de línea/fila (ej: "1", "2").',
  '- box_2d: arreglo de 4 números [ymin, xmin, ymax, xmax] en escala 0..1000 que encierre el círculo/cruz del pozo.',
  '- diametro_proyecto_m: diámetro de proyecto en metros (ej: 0.40, 0.50, 0.60, 0.80). Si no está indicado en el plano, estimá 0.50.',
  '- tiene_campana: true si el plano indica ensanche/campana/bulbo, false en caso contrario.',
  '- diametro_campana_proyecto_m: diámetro de campana en metros si tiene_campana es true (si no, null).',
  '- profundidad_teorica_m: profundidad teórica en metros si figura en el plano (si no figura, estimá 9.0).',
  'Devolvé también un campo "resumen" breve en español (Argentina) indicando qué elementos técnicos y cantidad de pozos/pilotes reconociste.',
  'Respondé estrictamente con el JSON solicitado.',
].join('\n');

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    resumen: { type: 'STRING' },
    pilotes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          codigo: { type: 'STRING' },
          eje_x: { type: 'STRING' },
          eje_y: { type: 'STRING' },
          box_2d: {
            type: 'ARRAY',
            items: { type: 'NUMBER' },
            minItems: 4,
            maxItems: 4,
          },
          diametro_proyecto_m: { type: 'NUMBER' },
          tiene_campana: { type: 'BOOLEAN' },
          diametro_campana_proyecto_m: {
            type: 'NUMBER',
            nullable: true,
          },
          profundidad_teorica_m: { type: 'NUMBER' },
        },
        required: [
          'codigo',
          'eje_x',
          'eje_y',
          'box_2d',
          'diametro_proyecto_m',
          'tiene_campana',
          'profundidad_teorica_m',
        ],
      },
    },
  },
  required: ['resumen', 'pilotes'],
};

function normalizarPilotes(pilotesRaw: DetectedPileRaw[]): NormalizedPile[] {
  return pilotesRaw.map((p, idx) => {
    let rawX = 20 + (idx % 4) * 20;
    let rawY = 25 + Math.floor(idx / 4) * 25;

    if (
      Array.isArray(p.box_2d) &&
      p.box_2d.length === 4 &&
      p.box_2d.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      const [ymin, xmin, ymax, xmax] = p.box_2d;
      rawX = (xmin + xmax) / 2 / 10;
      rawY = (ymin + ymax) / 2 / 10;
    } else if (typeof p.x_norm === 'number' && typeof p.y_norm === 'number') {
      rawX = p.x_norm / 10;
      rawY = p.y_norm / 10;
    } else if (typeof p.pos_x === 'number' && typeof p.pos_y === 'number') {
      rawX = p.pos_x;
      rawY = p.pos_y;
    }

    const diam =
      typeof p.diametro_proyecto_m === 'number' &&
      p.diametro_proyecto_m > 0.1 &&
      p.diametro_proyecto_m < 3
        ? Number(p.diametro_proyecto_m.toFixed(2))
        : 0.5;
    const tieneCampana = Boolean(p.tiene_campana);
    const diamCampana = tieneCampana
      ? typeof p.diametro_campana_proyecto_m === 'number' &&
        p.diametro_campana_proyecto_m > diam
        ? Number(p.diametro_campana_proyecto_m.toFixed(2))
        : Number((diam * 2).toFixed(2))
      : null;
    const prof =
      typeof p.profundidad_teorica_m === 'number' &&
      p.profundidad_teorica_m > 0.5 &&
      p.profundidad_teorica_m < 60
        ? Number(p.profundidad_teorica_m.toFixed(2))
        : 9.0;

    const rawCode = (p.codigo || `P${idx + 1}`)
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    const matchVerbose = rawCode.match(
      /^(?:POZO|POZ|PILOTE|PIL)[-_]?([A-Z0-9]+)$/
    );
    const codigo = matchVerbose ? `P${matchVerbose[1]}` : rawCode.slice(0, 6);

    return {
      codigo,
      eje_x: (p.eje_x || codigo.charAt(0) || 'P').trim().toUpperCase(),
      eje_y: (p.eje_y || codigo.slice(1) || String(idx + 1)).trim(),
      pos_x: Number(clamp(rawX, 2, 98).toFixed(2)),
      pos_y: Number(clamp(rawY, 2, 98).toFixed(2)),
      diametro_proyecto_m: diam,
      tiene_campana: tieneCampana,
      diametro_campana_proyecto_m: diamCampana,
      profundidad_teorica_m: prof,
    };
  });
}

async function ejecutarGeminiEscaneo(
  apiKey: string,
  primaryModel: string,
  body: ScanRequestBody,
  onProgress?: (paso: string, progreso: number) => void
): Promise<{ modelo: string; resumen: string; pilotes: NormalizedPile[] }> {
  const candidateModels = Array.from(
    new Set([
      primaryModel,
      'gemini-3-flash-preview',
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
    ])
  );

  let lastError = 'Error al consultar Gemini API.';

  for (let i = 0; i < candidateModels.length; i += 1) {
    const currentModel = candidateModels[i];
    onProgress?.(
      i === 0
        ? `Analizando plano real con ${currentModel}...`
        : `Reintentando análisis rápido con ${currentModel}...`,
      Math.min(82, 35 + i * 18)
    );

    // gemini-3-flash-preview y 3.1-flash-lite aceptan thinkingBudget: 0 (respuesta 5x-10x más rápida)
    const supportsZeroBudget = !currentModel.includes('3.5-flash-lite');
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      ...(supportsZeroBudget ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    };

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      currentModel
    )}:generateContent`;

    try {
      const geminiResp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(24000),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: PROMPT_ESCANEO_PLANO },
                {
                  inline_data: {
                    mime_type: body.mimeType,
                    data: body.dataBase64,
                  },
                },
              ],
            },
          ],
          generationConfig,
        }),
      });

      const rawText = await geminiResp.text();
      if (!geminiResp.ok) {
        let detail = `HTTP ${geminiResp.status} desde Gemini API.`;
        try {
          const errJson = JSON.parse(rawText) as {
            error?: { message?: string };
          };
          if (errJson.error?.message) detail = errJson.error.message;
        } catch {
          // conservar detalle por defecto
        }
        lastError = detail;
        if (
          geminiResp.status === 503 ||
          geminiResp.status === 429 ||
          geminiResp.status === 404 ||
          geminiResp.status === 400
        ) {
          continue;
        }
        throw new Error(detail);
      }

      const data = JSON.parse(rawText) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (!jsonText) {
        lastError = 'Gemini no devolvió contenido estructurado para el plano.';
        continue;
      }

      const parsed = JSON.parse(jsonText) as {
        resumen?: string;
        pilotes?: DetectedPileRaw[];
      };
      const pilotes = normalizarPilotes(parsed.pilotes ?? []);
      return {
        modelo: currentModel,
        resumen:
          parsed.resumen ||
          `Se detectaron ${pilotes.length} pozos en ${body.archivoNombre || 'el plano'}.`,
        pilotes,
      };
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === 'TimeoutError' || err.name === 'AbortError');
      if (isTimeout) {
        lastError = `Tiempo de espera agotado en ${currentModel}.`;
        continue;
      }
      lastError =
        err instanceof Error
          ? err.message
          : 'Error inesperado al consultar Gemini.';
      if (i === candidateModels.length - 1) {
        throw new Error(lastError);
      }
    }
  }

  throw new Error(lastError);
}

function geminiBlueprintPlugin(env: Record<string, string>): Plugin {
  const apiKey = (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  const model = (
    env.GEMINI_MODEL ||
    process.env.GEMINI_MODEL ||
    'gemini-3-flash-preview'
  ).trim();

  const jobs = new Map<string, ScanJobState>();

  function limpiarTrabajosViejos(): void {
    const ahora = Date.now();
    for (const [id, job] of jobs.entries()) {
      if (ahora - job.createdAt > JOB_TTL_MS) {
        jobs.delete(id);
      }
    }
  }

  const attachMiddleware = (middlewares: {
    use: (
      handler: (
        req: IncomingMessage,
        res: ServerResponse,
        next: () => void
      ) => void
    ) => void;
  }) => {
    middlewares.use(async (req, res, next) => {
      const fullUrl = req.url || '';
      const [urlPath, queryString = ''] = fullUrl.split('?');

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      if (urlPath === '/api/ia/estado' && req.method === 'GET') {
        sendJson(res, 200, {
          configurado: Boolean(apiKey),
          modelo: model,
          modoApi: 'async',
        });
        return;
      }

      // Consulta de estado de trabajo asíncrono (evita timeouts del proxy en móvil)
      if (urlPath === '/api/ia/trabajo' && req.method === 'GET') {
        const params = new URLSearchParams(queryString);
        const id = params.get('id') || '';
        const job = jobs.get(id);
        if (!job) {
          sendJson(res, 404, { error: 'Trabajo de escaneo no encontrado o expirado.' });
          return;
        }
        sendJson(res, 200, job);
        return;
      }

      // Inicio inmediato de escaneo asíncrono -> responde 202 en <100ms con jobId
      if (urlPath === '/api/ia/iniciar-escaneo' && req.method === 'POST') {
        if (!apiKey) {
          sendJson(res, 503, {
            error:
              'No hay una GEMINI_API_KEY configurada en .env.local del servidor.',
          });
          return;
        }

        try {
          const body = await readJsonBody<ScanRequestBody>(req);
          if (!body.dataBase64 || !body.mimeType) {
            sendJson(res, 400, {
              error: 'Faltan dataBase64 o mimeType del plano a escanear.',
            });
            return;
          }

          limpiarTrabajosViejos();
          const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const jobState: ScanJobState = {
            id: jobId,
            status: 'pending',
            paso: `Enviando plano a ${model}...`,
            progreso: 28,
            createdAt: Date.now(),
          };
          jobs.set(jobId, jobState);

          // Procesar en segundo plano para responder 202 de inmediato
          void ejecutarGeminiEscaneo(apiKey, model, body, (paso, progreso) => {
            const current = jobs.get(jobId);
            if (current && current.status === 'pending') {
              current.paso = paso;
              current.progreso = progreso;
            }
          })
            .then((resultado) => {
              const current = jobs.get(jobId);
              if (current) {
                current.status = 'done';
                current.progreso = 100;
                current.paso = `Gemini (${resultado.modelo}) detectó ${resultado.pilotes.length} pozo${resultado.pilotes.length === 1 ? '' : 's'}.`;
                current.resultado = resultado;
              }
            })
            .catch((err) => {
              const current = jobs.get(jobId);
              if (current) {
                current.status = 'error';
                current.progreso = 0;
                current.paso = 'Error en el escaneo con IA.';
                current.error =
                  err instanceof Error
                    ? err.message
                    : 'Error al analizar el plano con Gemini.';
              }
            });

          sendJson(res, 202, { jobId });
        } catch (err) {
          sendJson(res, 400, {
            error:
              err instanceof Error
                ? err.message
                : 'No se pudo iniciar el escaneo.',
          });
        }
        return;
      }

      // Endpoint síncrono retrocompatible
      if (urlPath === '/api/ia/escanear-plano' && req.method === 'POST') {
        if (!apiKey) {
          sendJson(res, 503, {
            error:
              'No hay una GEMINI_API_KEY configurada en .env.local del servidor.',
          });
          return;
        }
        try {
          const body = await readJsonBody<ScanRequestBody>(req);
          if (!body.dataBase64 || !body.mimeType) {
            sendJson(res, 400, {
              error: 'Faltan dataBase64 o mimeType del plano a escanear.',
            });
            return;
          }
          const resultado = await ejecutarGeminiEscaneo(apiKey, model, body);
          sendJson(res, 200, resultado);
        } catch (err) {
          sendJson(res, 502, {
            error:
              err instanceof Error
                ? err.message
                : 'Error inesperado al procesar el plano con Gemini.',
          });
        }
        return;
      }

      next();
    });
  };

  return {
    name: 'pilotar-gemini-blueprint-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

interface LocalDbSnapshot {
  obras: Array<Record<string, unknown>>;
  planos: Array<Record<string, unknown>>;
  pilotes: Array<Record<string, unknown>>;
  registros_obra: Array<Record<string, unknown>>;
  updated_at?: string;
}

function localSyncPlugin(): Plugin {
  const dbDir = path.resolve(process.cwd(), '.local-db');
  const uploadsDir = path.join(dbDir, 'uploads');
  const statePath = path.join(dbDir, 'state.json');

  function ensureDirs(): void {
    fs.mkdirSync(path.join(uploadsDir, 'planos'), { recursive: true });
    fs.mkdirSync(path.join(uploadsDir, 'fotos'), { recursive: true });
  }

  function leerLocal(): LocalDbSnapshot | null {
    try {
      if (!fs.existsSync(statePath)) return null;
      const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8')) as Partial<LocalDbSnapshot>;
      if (
        Array.isArray(parsed.obras) &&
        Array.isArray(parsed.planos) &&
        Array.isArray(parsed.pilotes) &&
        Array.isArray(parsed.registros_obra)
      ) {
        return parsed as LocalDbSnapshot;
      }
      return null;
    } catch {
      return null;
    }
  }

  function guardarLocal(snapshot: LocalDbSnapshot): LocalDbSnapshot {
    ensureDirs();
    const conMarca: LocalDbSnapshot = {
      ...snapshot,
      updated_at: new Date().toISOString(),
    };
    fs.writeFileSync(statePath, JSON.stringify(conMarca, null, 2), 'utf8');
    return conMarca;
  }

  function generarCodigoObraLocal(nombre: string, cantidad: number): string {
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
    return `OBR-${iniciales || 'NUE'}-${String(cantidad + 1).padStart(3, '0')}`;
  }

  function aplicarAccionLocal(
    db: LocalDbSnapshot,
    accion: Record<string, unknown>
  ): { nextDb: LocalDbSnapshot; resultado: unknown } {
    const ahora = new Date().toISOString();
    const tipo = String(accion.tipo || '');

    switch (tipo) {
      case 'upsert_registro': {
        const obraId = String(accion.obraId || '');
        const piloteId = String(accion.piloteId || '');
        const inp = (accion.input || {}) as Record<string, unknown>;
        const idx = db.registros_obra.findIndex((r) => r.pilote_id === piloteId);
        const actualizado = {
          id:
            idx >= 0
              ? String(db.registros_obra[idx].id)
              : `reg-${piloteId}-${Date.now()}`,
          pilote_id: piloteId,
          obra_id: obraId,
          estado: String(inp.estado || 'pendiente'),
          profundidad_real_m:
            typeof inp.profundidad_real_m === 'number'
              ? inp.profundidad_real_m
              : null,
          diametro_fuste_real_m:
            typeof inp.diametro_fuste_real_m === 'number'
              ? inp.diametro_fuste_real_m
              : null,
          campana_realizada:
            typeof inp.campana_realizada === 'boolean'
              ? inp.campana_realizada
              : null,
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
        return { nextDb: { ...db, registros_obra: registros }, resultado: actualizado };
      }

      case 'crear_obra': {
        const inp = (accion.input || {}) as Record<string, unknown>;
        const nombre = String(inp.nombre || '').trim();
        if (!nombre) throw new Error('El nombre de la obra es obligatorio.');
        const id = `obra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const cod = String(inp.codigo_obra || '').trim().toUpperCase();
        const nuevaObra = {
          id,
          codigo_obra: cod || generarCodigoObraLocal(nombre, db.obras.length),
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
        const obras = db.obras.map((o) =>
          o.id === obraId ? { ...o, activa: false, archivada_en: ahora } : o
        );
        return { nextDb: { ...db, obras }, resultado: { archivada: obraId } };
      }

      case 'reactivar_obra': {
        const obraId = String(accion.obraId || '');
        const obras = db.obras.map((o) =>
          o.id === obraId ? { ...o, activa: true, archivada_en: null } : o
        );
        return { nextDb: { ...db, obras }, resultado: { reactivada: obraId } };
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
        const inp = (accion.input || {}) as Record<string, unknown>;
        const id = `pil-${obraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const tieneCampana = Boolean(inp.tiene_campana);
        const nuevoPilote = {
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
        const nuevoRegistro = {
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
        const planoNuevo = accion.planoNuevo as Record<string, unknown>;
        const detectados = Array.isArray(accion.pilotesDetectados)
          ? (accion.pilotesDetectados as Array<Record<string, unknown>>)
          : [];
        const planoId = `plano-${obraId}-${Date.now()}`;
        const plano = {
          ...planoNuevo,
          id: planoId,
          obra_id: obraId,
          actualizado_en: ahora,
        };
        const pilotesOtras = db.pilotes.filter((p) => p.obra_id !== obraId);
        const registrosOtras = db.registros_obra.filter(
          (r) => r.obra_id !== obraId
        );
        const baseTs = Date.now();
        const nuevosPilotes: Array<Record<string, unknown>> = [];
        const nuevosRegistros: Array<Record<string, unknown>> = [];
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
            pilotes: [...pilotesOtras, ...nuevosPilotes],
            registros_obra: [...registrosOtras, ...nuevosRegistros],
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
        const rotacion = Number(accion.rotacion ?? 0);
        const planos = db.planos.map((pl) =>
          pl.id === planoId ? { ...pl, rotacion_grados: rotacion } : pl
        );
        return { nextDb: { ...db, planos }, resultado: { ok: true } };
      }

      case 'actualizar_coordenadas': {
        const lista = Array.isArray(accion.actualizaciones)
          ? (accion.actualizaciones as Array<{
              id: string;
              pos_x: number;
              pos_y: number;
            }>)
          : [];
        const mapa = new Map(lista.map((u) => [u.id, u]));
        const pilotes = db.pilotes.map((p) => {
          const upd = mapa.get(String(p.id));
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
        throw new Error(`Acción desconocida: ${tipo}`);
    }
  }

  const attachSync = (middlewares: {
    use: (
      handler: (
        req: IncomingMessage,
        res: ServerResponse,
        next: () => void
      ) => void
    ) => void;
  }) => {
    middlewares.use(async (req, res, next) => {
      const [urlPath] = (req.url || '').split('?');

      if (urlPath === '/api/datos' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        sendJson(res, 200, { snapshot: leerLocal(), synced: true });
        return;
      }

      if (urlPath === '/api/datos' && req.method === 'POST') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        try {
          const body = await readJsonBody<Record<string, unknown>>(req);
          const actual = leerLocal();
          if (body.tipo === 'inicializar_si_vacio') {
            if (actual) {
              sendJson(res, 200, {
                snapshot: actual,
                resultado: { initialized: false },
              });
              return;
            }
            const guardado = guardarLocal(body.snapshot as LocalDbSnapshot);
            sendJson(res, 200, {
              snapshot: guardado,
              resultado: { initialized: true },
            });
            return;
          }
          if (body.tipo === 'reiniciar_demo') {
            const guardado = guardarLocal(body.snapshot as LocalDbSnapshot);
            sendJson(res, 200, {
              snapshot: guardado,
              resultado: { reset: true },
            });
            return;
          }
          const base: LocalDbSnapshot = actual ?? {
            obras: [],
            planos: [],
            pilotes: [],
            registros_obra: [],
          };
          const { nextDb, resultado } = aplicarAccionLocal(base, body);
          const guardado = guardarLocal(nextDb);
          sendJson(res, 200, { snapshot: guardado, resultado });
        } catch (err) {
          sendJson(res, 400, {
            error:
              err instanceof Error ? err.message : 'Error al guardar datos.',
          });
        }
        return;
      }

      if (urlPath === '/api/archivos/subir' && req.method === 'POST') {
        res.setHeader('Cache-Control', 'no-store');
        try {
          const body = await readJsonBody<{
            carpeta?: 'planos' | 'fotos';
            nombre?: string;
            mimeType?: string;
            dataBase64?: string;
          }>(req);
          const carpeta = body.carpeta === 'fotos' ? 'fotos' : 'planos';
          const mimeType = body.mimeType || 'image/webp';
          const ext = mimeType.includes('webp')
            ? 'webp'
            : mimeType.includes('png')
              ? 'png'
              : 'jpg';
          const safe = (body.nombre || `archivo.${ext}`)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9._-]/g, '-')
            .slice(0, 64);
          const fileName = `${Date.now()}-${safe.includes('.') ? safe : `${safe}.${ext}`}`;
          ensureDirs();
          const fullPath = path.join(uploadsDir, carpeta, fileName);
          fs.writeFileSync(fullPath, Buffer.from(body.dataBase64 || '', 'base64'));
          sendJson(res, 200, { url: `/local-uploads/${carpeta}/${fileName}` });
        } catch (err) {
          sendJson(res, 400, {
            error:
              err instanceof Error ? err.message : 'Error al subir archivo.',
          });
        }
        return;
      }

      if (urlPath.startsWith('/local-uploads/') && req.method === 'GET') {
        const rel = urlPath.replace(/^\/local-uploads\//, '');
        const resolved = path.resolve(uploadsDir, rel);
        if (
          resolved.startsWith(uploadsDir) &&
          fs.existsSync(resolved) &&
          fs.statSync(resolved).isFile()
        ) {
          const ext = path.extname(resolved).toLowerCase();
          const contentType =
            ext === '.webp'
              ? 'image/webp'
              : ext === '.png'
                ? 'image/png'
                : 'image/jpeg';
          res.statusCode = 200;
          res.setHeader('Content-Type', contentType);
          res.setHeader('Cache-Control', 'public, max-age=3600');
          fs.createReadStream(resolved).pipe(res);
          return;
        }
      }

      next();
    });
  };

  return {
    name: 'pilotar-local-sync-api',
    configureServer(server) {
      attachSync(server.middlewares);
    },
    configurePreviewServer(server) {
      attachSync(server.middlewares);
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      geminiBlueprintPlugin(env),
      localSyncPlugin(),
    ],
  };
});
