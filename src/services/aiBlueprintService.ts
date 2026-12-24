import type { NuevoPiloteInput } from '../types/database';
import { apiUrl } from '../utils/apiBase';

export interface EstadoIA {
  configurado: boolean;
  modelo: string;
  modoApi?: 'sync' | 'async';
}

export interface ResultadoEscaneoIA {
  modelo: string;
  resumen: string;
  pilotes: NuevoPiloteInput[];
}

interface ScanJobPollResponse {
  id?: string;
  status?: 'pending' | 'done' | 'error';
  paso?: string;
  progreso?: number;
  resultado?: ResultadoEscaneoIA;
  error?: string;
}

export async function consultarEstadoIA(): Promise<EstadoIA> {
  try {
    const resp = await fetch(apiUrl('/api/ia/estado'));
    if (!resp.ok) {
      return { configurado: false, modelo: '' };
    }
    return (await resp.json()) as EstadoIA;
  } catch {
    return { configurado: false, modelo: '' };
  }
}

async function parseJsonSafe<T>(resp: Response): Promise<T & { error?: string }> {
  const rawText = await resp.text();
  try {
    return JSON.parse(rawText) as T & { error?: string };
  } catch {
    if (!resp.ok) {
      throw new Error(
        `Error del servidor (HTTP ${resp.status}). ${rawText.slice(0, 140)}`
      );
    }
    throw new Error('La respuesta del servidor no tiene formato JSON válido.');
  }
}

/**
 * Escanea el plano con Gemini Vision.
 * - En Vercel (modoApi: 'sync'): llama directo a POST /api/ia/escanear-plano (Fluid Compute 300s).
 * - En entorno local Vite (modoApi: 'async'): usa cola asíncrona + polling anti-timeout.
 */
export async function escanearPlanoConGemini(
  params: {
    mimeType: string;
    dataBase64: string;
    archivoNombre: string;
    modoApi?: 'sync' | 'async';
  },
  onProgreso?: (paso: string, progreso: number) => void
): Promise<ResultadoEscaneoIA> {
  const { modoApi = 'sync', ...bodyParams } = params;

  if (modoApi === 'sync') {
    onProgreso?.('Analizando plano real con Gemini Vision...', 55);
    const resp = await fetch(apiUrl('/api/ia/escanear-plano'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyParams),
    });
    const payload = await parseJsonSafe<Partial<ResultadoEscaneoIA>>(resp);
    if (!resp.ok) {
      throw new Error(
        payload.error || `No se pudo escanear el plano (HTTP ${resp.status}).`
      );
    }
    return {
      modelo: payload.modelo || 'gemini-3-flash-preview',
      resumen: payload.resumen || 'Escaneo completado.',
      pilotes: Array.isArray(payload.pilotes) ? payload.pilotes : [],
    };
  }

  // Modo asíncrono local
  const startResp = await fetch(apiUrl('/api/ia/iniciar-escaneo'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyParams),
  });

  const startData = await parseJsonSafe<{ jobId?: string }>(startResp);
  if (!startResp.ok || !startData.jobId) {
    throw new Error(
      startData.error ||
        `No se pudo iniciar el escaneo (HTTP ${startResp.status}).`
    );
  }

  const jobId = startData.jobId;
  const maxIntentos = 75;

  for (let intento = 0; intento < maxIntentos; intento += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 900));

    const pollResp = await fetch(
      apiUrl(`/api/ia/trabajo?id=${encodeURIComponent(jobId)}`)
    );
    const job = await parseJsonSafe<ScanJobPollResponse>(pollResp);

    if (!pollResp.ok) {
      throw new Error(
        job.error ||
          `Error al consultar estado del escaneo (HTTP ${pollResp.status}).`
      );
    }

    if (job.paso && typeof job.progreso === 'number') {
      onProgreso?.(job.paso, job.progreso);
    }

    if (job.status === 'done' && job.resultado) {
      return {
        modelo: job.resultado.modelo || 'gemini-3-flash-preview',
        resumen: job.resultado.resumen || 'Escaneo completado.',
        pilotes: Array.isArray(job.resultado.pilotes)
          ? job.resultado.pilotes
          : [],
      };
    }

    if (job.status === 'error') {
      throw new Error(
        job.error || 'Gemini no pudo completar el análisis del plano.'
      );
    }
  }

  throw new Error(
    'El escaneo demoró demasiado tiempo. Probá nuevamente o agregá los pines manualmente.'
  );
}

/**
 * Rasteriza un elemento <svg> en pantalla a JPEG Base64 para enviarlo a Gemini Vision.
 */
export async function rasterizarSvgABase64Png(
  svgElement: SVGSVGElement
): Promise<{ mimeType: string; dataBase64: string }> {
  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svgElement);
  const svgBlob = new Blob([svgString], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error('No se pudo rasterizar el plano SVG de muestra.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const dataBase64 = dataUrl.split(',')[1] || '';
    return { mimeType: 'image/jpeg', dataBase64 };
  } finally {
    URL.revokeObjectURL(url);
  }
}
