import * as pdfjsLib from 'pdfjs-dist';
import type { RotacionPlano } from '../types/database';

let workerInicializado = false;

async function asegurarWorkerPdf(): Promise<void> {
  if (workerInicializado) return;
  const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs');
  if (workerMod?.WorkerMessageHandler) {
    (globalThis as Record<string, unknown>).pdfjsWorker = workerMod;
  }
  workerInicializado = true;
}

export interface PdfRenderResult {
  previewDataUrl: string;
  geminiBase64: string;
  geminiMimeType: string;
  aspectRatio: number;
  width: number;
  height: number;
  totalPaginas: number;
}

const TARGET_MAX_DIMENSION = 3800;
const MAX_PREVIEW_DATAURL_CHARS = 3_400_000;

function exportarCanvasPlanoNitido(canvas: HTMLCanvasElement): string {
  // PNG sin pérdida mantiene líneas finas y textos de AutoCAD 100% nítidos;
  // en planos técnicos con fondo blanco suele pesar muy poco (~400 KB - 1.5 MB).
  const pngUrl = canvas.toDataURL('image/png');
  if (pngUrl.length <= MAX_PREVIEW_DATAURL_CHARS) {
    return pngUrl;
  }

  const webp95 = canvas.toDataURL('image/webp', 0.95);
  if (
    webp95.startsWith('data:image/webp') &&
    webp95.length <= MAX_PREVIEW_DATAURL_CHARS
  ) {
    return webp95;
  }

  const webp88 = canvas.toDataURL('image/webp', 0.88);
  if (
    webp88.startsWith('data:image/webp') &&
    webp88.length <= MAX_PREVIEW_DATAURL_CHARS
  ) {
    return webp88;
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Renderiza la página seleccionada (por defecto página 1) de un archivo PDF real
 * (ej. planos de AutoCAD como EST 01.pdf) a un canvas de muy alta resolución,
 * preservando exactamente su relación de aspecto original.
 */
export async function renderizarPdfAImagen(
  file: File,
  paginaNumero = 1
): Promise<PdfRenderResult> {
  await asegurarWorkerPdf();
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  });
  const pdf = await loadingTask.promise;
  const pageNum = Math.max(1, Math.min(pdf.numPages, paginaNumero));
  const page = await pdf.getPage(pageNum);

  const baseViewport = page.getViewport({ scale: 1 });
  const maxSide = Math.max(baseViewport.width, baseViewport.height);
  const scale = Math.min(4.5, Math.max(2.0, TARGET_MAX_DIMENSION / maxSide));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo 2D para renderizar el PDF.');
  }

  // Fondo blanco sólido típico de planos CAD
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    canvas,
    viewport,
  }).promise;

  const previewDataUrl = exportarCanvasPlanoNitido(canvas);

  // Para Gemini enviamos JPEG nítido a máx 1600px (rápido incluso en 4G/5G móvil)
  const { geminiBase64, geminiMimeType } = generarJpegParaIA(canvas);

  await loadingTask.destroy();

  return {
    previewDataUrl,
    geminiBase64,
    geminiMimeType,
    aspectRatio: canvas.width / canvas.height,
    width: canvas.width,
    height: canvas.height,
    totalPaginas: pdf.numPages,
  };
}

function generarJpegParaIA(sourceCanvas: HTMLCanvasElement): {
  geminiBase64: string;
  geminiMimeType: string;
} {
  const aiCanvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    1600 / Math.max(sourceCanvas.width, sourceCanvas.height)
  );
  aiCanvas.width = Math.round(sourceCanvas.width * scale);
  aiCanvas.height = Math.round(sourceCanvas.height * scale);
  const gCtx = aiCanvas.getContext('2d');
  if (gCtx) {
    gCtx.fillStyle = '#FFFFFF';
    gCtx.fillRect(0, 0, aiCanvas.width, aiCanvas.height);
    gCtx.imageSmoothingEnabled = true;
    gCtx.imageSmoothingQuality = 'high';
    gCtx.drawImage(sourceCanvas, 0, 0, aiCanvas.width, aiCanvas.height);
    const jpegUrl = aiCanvas.toDataURL('image/jpeg', 0.88);
    return {
      geminiBase64: jpegUrl.split(',')[1] || '',
      geminiMimeType: 'image/jpeg',
    };
  }
  const fallbackUrl = sourceCanvas.toDataURL('image/jpeg', 0.85);
  return {
    geminiBase64: fallbackUrl.split(',')[1] || '',
    geminiMimeType: 'image/jpeg',
  };
}

/**
 * Rota físicamente una imagen DataURL 90° en sentido horario.
 * Útil antes de escanear con Gemini si el plano CAD vino girado.
 */
export async function rotarImagenDataUrl90(
  dataUrl: string
): Promise<{
  dataUrl: string;
  geminiBase64: string;
  geminiMimeType: string;
  aspectRatio: number;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo rotar la imagen del plano.'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight;
  canvas.height = img.naturalWidth;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexto 2D no disponible.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  const rotatedUrl = exportarCanvasPlanoNitido(canvas);

  const { geminiBase64, geminiMimeType } = generarJpegParaIA(canvas);
  return {
    dataUrl: rotatedUrl,
    geminiBase64,
    geminiMimeType,
    aspectRatio: canvas.width / canvas.height,
  };
}

/**
 * Transforma coordenadas porcentuales (0..100) del plano base (0°)
 * a la vista rotada en sentido horario (0°, 90°, 180°, 270°).
 */
export function transformarCoordPorRotacion(
  posX: number,
  posY: number,
  rotacion: RotacionPlano
): { x: number; y: number } {
  switch (rotacion) {
    case 90:
      return { x: Number((100 - posY).toFixed(2)), y: Number(posX.toFixed(2)) };
    case 180:
      return {
        x: Number((100 - posX).toFixed(2)),
        y: Number((100 - posY).toFixed(2)),
      };
    case 270:
      return { x: Number(posY.toFixed(2)), y: Number((100 - posX).toFixed(2)) };
    default:
      return { x: posX, y: posY };
  }
}

/**
 * Transformación inversa: convierte un clic en la vista rotada
 * nuevamente a coordenadas canónicas (0°) del plano.
 */
export function invertirCoordPorRotacion(
  viewX: number,
  viewY: number,
  rotacion: RotacionPlano
): { posX: number; posY: number } {
  switch (rotacion) {
    case 90:
      return {
        posX: Number(viewY.toFixed(2)),
        posY: Number((100 - viewX).toFixed(2)),
      };
    case 180:
      return {
        posX: Number((100 - viewX).toFixed(2)),
        posY: Number((100 - viewY).toFixed(2)),
      };
    case 270:
      return {
        posX: Number((100 - viewY).toFixed(2)),
        posY: Number(viewX.toFixed(2)),
      };
    default:
      return { posX: viewX, posY: viewY };
  }
}

/**
 * Normaliza etiquetas largas de planos (ej. "POZ1", "POZO 14", "PILOTE 5")
 * a códigos compactos de obra ("P1", "P14", "P5", "PG", "A1").
 */
export function acortarCodigoPilote(raw: string): string {
  const limpio = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!limpio) return 'P1';

  const matchPozo = limpio.match(/^(?:POZO|POZ|PILOTE|PIL)[-_]?([A-Z0-9]+)$/);
  if (matchPozo) {
    return `P${matchPozo[1]}`;
  }

  return limpio.slice(0, 6);
}
