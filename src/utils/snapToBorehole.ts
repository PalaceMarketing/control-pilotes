/**
 * Motor de centrado de precisión sobre planos técnicos CAD (PDF / imagen).
 *
 * Los modelos de visión (Gemini) ubican cada pozo con una aproximación de ±1%–3%
 * sobre láminas amplias de AutoCAD. Este módulo analiza directamente los píxeles
 * del plano renderizado alrededor de cada pin y busca el centro geométrico exacto
 * del círculo / cruz del pozo (anillo oscuro con simetría en los 4 cuadrantes +
 * ejes ortogonales), ajustando el pin con precisión de ~1 px (±0.06%).
 */

export interface PuntoPorcentaje {
  pos_x: number;
  pos_y: number;
}

export interface ResultadoCentrado extends PuntoPorcentaje {
  centrado: boolean;
  confianza: number;
  desplazamientoPct: number;
}

interface MapaTinta {
  width: number;
  height: number;
  ink: Uint8Array;
  inkDilated: Uint8Array;
}

const ANGLES_COUNT = 24;
const COS_24 = Array.from({ length: ANGLES_COUNT }, (_, i) =>
  Math.cos((i * 2 * Math.PI) / ANGLES_COUNT)
);
const SIN_24 = Array.from({ length: ANGLES_COUNT }, (_, i) =>
  Math.sin((i * 2 * Math.PI) / ANGLES_COUNT)
);

const DIAG_COS = [Math.SQRT1_2, -Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2];
const DIAG_SIN = [Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, -Math.SQRT1_2];

const AXIS_DX = [1, -1, 0, 0];
const AXIS_DY = [0, 0, 1, -1];

const RADIOS_CANDIDATOS = [5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 21, 24, 28];

async function construirMapaTinta(imageDataUrl: string): Promise<MapaTinta> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('No se pudo cargar la imagen del plano para centrar.'));
    el.src = imageDataUrl;
  });

  const maxSide = 1600;
  const scale = Math.min(
    1,
    maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
  );
  const width = Math.max(100, Math.round(img.naturalWidth * scale));
  const height = Math.max(100, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Contexto 2D no disponible.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const { data } = ctx.getImageData(0, 0, width, height);
  const total = width * height;
  const ink = new Uint8Array(total);

  // Detectar trazos oscuros (negro/gris técnico de AutoCAD sobre fondo claro)
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    const lum = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
    if (lum < 195) {
      ink[i] = 1;
    }
  }

  // Dilatación 3x3 (tolerancia ±1 px para arcos finos de AutoCAD)
  const inkDilated = new Uint8Array(total);
  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const idx = row + x;
      if (
        ink[idx] ||
        ink[idx - 1] ||
        ink[idx + 1] ||
        ink[idx - width] ||
        ink[idx + width] ||
        ink[idx - width - 1] ||
        ink[idx - width + 1] ||
        ink[idx + width - 1] ||
        ink[idx + width + 1]
      ) {
        inkDilated[idx] = 1;
      }
    }
  }

  return { width, height, ink, inkDilated };
}

function evaluarCandidatoCirculo(
  mapa: MapaTinta,
  cx: number,
  cy: number,
  r: number
): number {
  const { width, height, ink, inkDilated } = mapa;
  if (cx - r - 2 < 0 || cx + r + 2 >= width || cy - r - 2 < 0 || cy + r + 2 >= height) {
    return -1;
  }

  let q0 = 0;
  let q1 = 0;
  let q2 = 0;
  let q3 = 0;

  for (let i = 0; i < ANGLES_COUNT; i += 1) {
    const px = Math.round(cx + COS_24[i] * r);
    const py = Math.round(cy + SIN_24[i] * r);
    if (inkDilated[py * width + px]) {
      if (i < 6) q0 += 1;
      else if (i < 12) q1 += 1;
      else if (i < 18) q2 += 1;
      else q3 += 1;
    }
  }

  // Cada cuadrante tiene 6 muestras. Exigimos simetría real en los 4 cuadrantes
  // para descartar líneas rectas, esquinas o etiquetas de texto.
  const minQuad = Math.min(q0, q1, q2, q3) / 6;
  if (minQuad < 0.5) return -1;

  const ringCoverage = (q0 + q1 + q2 + q3) / ANGLES_COUNT;
  if (ringCoverage < 0.72) return -1;

  // Bonus por cruz / ejes ortogonales pasando por el centro (típico de pozos CAD)
  let axisHits = 0;
  const axisR1 = Math.max(2, Math.round(r * 0.55));
  const axisR2 = Math.min(Math.round(r * 1.45), Math.min(width, height));
  for (let d = 0; d < 4; d += 1) {
    const ax1 = cx + AXIS_DX[d] * axisR1;
    const ay1 = cy + AXIS_DY[d] * axisR1;
    if (ax1 >= 0 && ax1 < width && ay1 >= 0 && ay1 < height) {
      if (inkDilated[ay1 * width + ax1]) axisHits += 1;
    }
    const ax2 = cx + AXIS_DX[d] * axisR2;
    const ay2 = cy + AXIS_DY[d] * axisR2;
    if (ax2 >= 0 && ax2 < width && ay2 >= 0 && ay2 < height) {
      if (inkDilated[ay2 * width + ax2]) axisHits += 1;
    }
  }
  const axisBonus = (axisHits / 8) * 0.24;

  // Bonus suave si los 4 sectores diagonales interiores son blancos (círculo hueco con cruz)
  let whiteDiag = 0;
  const diagR = Math.max(2, r * 0.52);
  for (let d = 0; d < 4; d += 1) {
    const dx = Math.round(cx + DIAG_COS[d] * diagR);
    const dy = Math.round(cy + DIAG_SIN[d] * diagR);
    if (!ink[dy * width + dx]) whiteDiag += 1;
  }
  const hollowBonus = (whiteDiag / 4) * 0.16;

  // Bonus muy leve por el punto central exacto si tiene intersección de cruz
  const centerBonus = inkDilated[cy * width + cx] ? 0.08 : 0;

  // Preferencia leve por el círculo interior compacto del fuste (6..16 px) sobre
  // anillos muy grandes si ambos son concéntricos
  const compactBonus = r >= 6 && r <= 16 ? 0.05 : 0;

  return ringCoverage + minQuad * 0.2 + axisBonus + hollowBonus + centerBonus + compactBonus;
}

function buscarCentroPozoLocal(
  mapa: MapaTinta,
  gx: number,
  gy: number,
  radioBusquedaPx: number,
  ocupados: Array<{ x: number; y: number; r: number }>
): { x: number; y: number; r: number; score: number } | null {
  const { width, height } = mapa;
  const minX = Math.max(8, Math.round(gx - radioBusquedaPx));
  const maxX = Math.min(width - 9, Math.round(gx + radioBusquedaPx));
  const minY = Math.max(8, Math.round(gy - radioBusquedaPx));
  const maxY = Math.min(height - 9, Math.round(gy + radioBusquedaPx));

  const estaOcupado = (x: number, y: number) =>
    ocupados.some((o) => Math.hypot(x - o.x, y - o.y) < Math.max(10, o.r * 1.15));

  // Pasada gruesa (paso 2 px)
  let best = { x: gx, y: gy, r: 0, score: -1 };
  for (let y = minY; y <= maxY; y += 2) {
    for (let x = minX; x <= maxX; x += 2) {
      const dist = Math.hypot(x - gx, y - gy);
      if (dist > radioBusquedaPx) continue;
      if (estaOcupado(x, y)) continue;

      const distPenalty = (dist / radioBusquedaPx) * 0.22;
      for (const r of RADIOS_CANDIDATOS) {
        const s = evaluarCandidatoCirculo(mapa, x, y, r);
        if (s < 0) continue;
        const totalScore = s - distPenalty;
        if (totalScore > best.score) {
          best = { x, y, r, score: totalScore };
        }
      }
    }
  }

  if (best.score < 0.88) return null;

  // Pasada fina (paso 1 px alrededor del ganador ±3 px)
  let refined = { ...best };
  const rSet = Array.from(
    new Set([Math.max(4, best.r - 1), best.r, best.r + 1])
  );
  for (let y = Math.max(6, best.y - 3); y <= Math.min(height - 7, best.y + 3); y += 1) {
    for (let x = Math.max(6, best.x - 3); x <= Math.min(width - 7, best.x + 3); x += 1) {
      if (estaOcupado(x, y)) continue;
      const dist = Math.hypot(x - gx, y - gy);
      const distPenalty = (dist / radioBusquedaPx) * 0.22;
      for (const r of rSet) {
        const s = evaluarCandidatoCirculo(mapa, x, y, r);
        if (s < 0) continue;
        const totalScore = s - distPenalty;
        if (totalScore > refined.score) {
          refined = { x, y, r, score: totalScore };
        }
      }
    }
  }

  return refined;
}

/**
 * Centra automáticamente una lista de pines sobre los círculos / cruces reales
 * de los pozos dibujados en el plano.
 */
export async function autocentrarPinesEnPlano(
  imageDataUrl: string,
  pines: PuntoPorcentaje[],
  radioBusquedaPct = 3.6
): Promise<ResultadoCentrado[]> {
  if (pines.length === 0) return [];
  const mapa = await construirMapaTinta(imageDataUrl);
  const radioPx = Math.max(
    26,
    Math.round((Math.max(mapa.width, mapa.height) * radioBusquedaPct) / 100)
  );

  const ocupados: Array<{ x: number; y: number; r: number }> = [];
  const resultados: ResultadoCentrado[] = [];

  for (const pin of pines) {
    const gx = (pin.pos_x / 100) * mapa.width;
    const gy = (pin.pos_y / 100) * mapa.height;

    const match = buscarCentroPozoLocal(mapa, gx, gy, radioPx, ocupados);
    if (match) {
      ocupados.push({ x: match.x, y: match.y, r: match.r });
      const nx = Number(((match.x / mapa.width) * 100).toFixed(2));
      const ny = Number(((match.y / mapa.height) * 100).toFixed(2));
      const delta = Number(
        Math.hypot(nx - pin.pos_x, ny - pin.pos_y).toFixed(2)
      );
      resultados.push({
        pos_x: nx,
        pos_y: ny,
        centrado: true,
        confianza: Number(match.score.toFixed(2)),
        desplazamientoPct: delta,
      });
    } else {
      resultados.push({
        pos_x: pin.pos_x,
        pos_y: pin.pos_y,
        centrado: false,
        confianza: 0,
        desplazamientoPct: 0,
      });
    }
  }

  return resultados;
}
