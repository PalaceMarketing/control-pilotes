import type { IncomingMessage, ServerResponse } from 'node:http';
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

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), geminiBlueprintPlugin(env)],
  };
});
