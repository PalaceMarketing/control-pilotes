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
  diametro_proyecto_m?: number;
  tiene_campana?: boolean;
  diametro_campana_proyecto_m?: number | null;
  profundidad_teorica_m?: number;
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
  '- diametro_proyecto_m: diámetro de proyecto en metros (ej: 0.40, 0.50, 0.60, 0.80). Si no figura en el plano, estimá 0.50.',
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

function normalizarPilotes(pilotesRaw: DetectedPileRaw[]) {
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

const CORS_HEADERS = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const primaryModel = (
    process.env.GEMINI_MODEL || 'gemini-3-flash-preview'
  ).trim();

  if (!apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY no está configurada en Vercel.' },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  let body: ScanRequestBody;
  try {
    body = (await request.json()) as ScanRequestBody;
  } catch {
    return Response.json(
      { error: 'Cuerpo JSON inválido.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (!body.dataBase64 || !body.mimeType) {
    return Response.json(
      { error: 'Faltan dataBase64 o mimeType del plano a escanear.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const candidateModels = Array.from(
    new Set([
      primaryModel,
      'gemini-3-flash-preview',
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
    ])
  );

  let lastError = 'Error al consultar Gemini API.';

  for (const currentModel of candidateModels) {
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
        signal: AbortSignal.timeout(30000),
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
        if ([400, 404, 429, 503].includes(geminiResp.status)) {
          continue;
        }
        return Response.json(
          { error: detail },
          { status: geminiResp.status, headers: CORS_HEADERS }
        );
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

      return Response.json(
        {
          modelo: currentModel,
          resumen:
            parsed.resumen ||
            `Se detectaron ${pilotes.length} pozos en ${body.archivoNombre || 'el plano'}.`,
          pilotes,
        },
        {
          headers: CORS_HEADERS,
        }
      );
    } catch (err) {
      lastError =
        err instanceof Error ? err.message : 'Error consultando Gemini API.';
    }
  }

  return Response.json(
    { error: lastError },
    { status: 502, headers: CORS_HEADERS }
  );
}
