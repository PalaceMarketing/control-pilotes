import type { EstadoPilote, Pilote } from '../types/database';

export interface EstadoVisualConfig {
  label: string;
  shortLabel: string;
  /** Pin sólido compacto para tarjetas y tabla */
  pinBg: string;
  pinBorder: string;
  pinText: string;
  pinRing: string;
  /** Marcador fino semitransparente sobre el plano técnico */
  markerBorder: string;
  markerFill: string;
  markerDot: string;
  /** Badge en tabla y fichas */
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  dotColor: string;
  /** Botón de estado en el formulario de campo */
  buttonActive: string;
}

export const ESTADO_CONFIG: Record<EstadoPilote, EstadoVisualConfig> = {
  pendiente: {
    label: 'Pendiente',
    shortLabel: 'Pend.',
    pinBg: 'bg-slate-600',
    pinBorder: 'border-white',
    pinText: 'text-white',
    pinRing: 'ring-slate-500/40',
    markerBorder: 'border-slate-600',
    markerFill: 'bg-slate-500/20',
    markerDot: 'bg-slate-700',
    badgeBg: 'bg-slate-100',
    badgeText: 'text-slate-700',
    badgeBorder: 'border-slate-300',
    dotColor: 'bg-slate-500',
    buttonActive: 'bg-slate-800 text-white border-slate-900 shadow-sm',
  },
  en_proceso: {
    label: 'En proceso',
    shortLabel: 'Proceso',
    pinBg: 'bg-amber-500',
    pinBorder: 'border-[#0F172A]',
    pinText: 'text-[#0F172A]',
    pinRing: 'ring-amber-400/50',
    markerBorder: 'border-amber-500',
    markerFill: 'bg-amber-400/28',
    markerDot: 'bg-amber-600',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-900',
    badgeBorder: 'border-amber-400',
    dotColor: 'bg-amber-500',
    buttonActive: 'bg-amber-500 text-[#0F172A] border-amber-600 shadow-sm',
  },
  terminado: {
    label: 'Terminado',
    shortLabel: 'Term.',
    pinBg: 'bg-emerald-600',
    pinBorder: 'border-white',
    pinText: 'text-white',
    pinRing: 'ring-emerald-500/40',
    markerBorder: 'border-emerald-600',
    markerFill: 'bg-emerald-500/25',
    markerDot: 'bg-emerald-700',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-900',
    badgeBorder: 'border-emerald-400',
    dotColor: 'bg-emerald-600',
    buttonActive: 'bg-emerald-600 text-white border-emerald-700 shadow-sm',
  },
  observado: {
    label: 'Observado',
    shortLabel: 'Obs.',
    pinBg: 'bg-red-600',
    pinBorder: 'border-white',
    pinText: 'text-white',
    pinRing: 'ring-red-500/50',
    markerBorder: 'border-red-600',
    markerFill: 'bg-red-500/25',
    markerDot: 'bg-red-700',
    badgeBg: 'bg-red-100',
    badgeText: 'text-red-900',
    badgeBorder: 'border-red-400',
    dotColor: 'bg-red-600',
    buttonActive: 'bg-red-600 text-white border-red-700 shadow-sm',
  },
};

export const ESTADOS_ORDEN: EstadoPilote[] = [
  'pendiente',
  'en_proceso',
  'terminado',
  'observado',
];

export function formatMetros(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  return `${valor.toFixed(2)} m`;
}

export function formatDiametroCm(metros: number | null | undefined): string {
  if (metros === null || metros === undefined || Number.isNaN(metros)) return '—';
  const cm = Math.round(metros * 100);
  return `${cm} cm`;
}

/**
 * Determina si el pozo se ejecutó con campana (true = c/c) o sin campana (false = s/c),
 * manteniendo compatibilidad con registros guardados anteriormente.
 */
export function resolverCampanaRealizada(
  pilote: Pick<Pilote, 'tiene_campana'>,
  registro: { campana_realizada?: boolean | null; diametro_campana_real_m: number | null; estado: EstadoPilote }
): boolean {
  if (typeof registro.campana_realizada === 'boolean') {
    return registro.campana_realizada;
  }
  if (registro.diametro_campana_real_m !== null) {
    return true;
  }
  if (registro.estado === 'terminado') {
    return pilote.tiene_campana;
  }
  return pilote.tiene_campana;
}

/**
 * Formatea la etiqueta compacta sobre el círculo del pozo en el plano:
 * ej. "9.5m c/c" (con campana) o "9.5m s/c" (sin campana).
 */
export function formatEtiquetaProfundidad(
  profundidadRealM: number | null | undefined,
  conCampana: boolean
): string | null {
  if (
    profundidadRealM === null ||
    profundidadRealM === undefined ||
    Number.isNaN(profundidadRealM) ||
    profundidadRealM <= 0
  ) {
    return null;
  }
  const numCorto = Number(profundidadRealM.toFixed(2)).toString();
  return `${numCorto}m ${conCampana ? 'c/c' : 's/c'}`;
}

export function formatM3(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  return `${valor.toFixed(2)} m³`;
}

export function formatFechaHoraAR(isoString: string | null | undefined): string {
  if (!isoString) return 'Sin registro';
  const fecha = new Date(isoString);
  if (Number.isNaN(fecha.getTime())) return 'Sin registro';
  const dia = String(fecha.getDate()).padStart(2, '0');
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const hora = String(fecha.getHours()).padStart(2, '0');
  const min = String(fecha.getMinutes()).padStart(2, '0');
  return `${dia}/${mes} ${hora}:${min}`;
}

/**
 * Estima el volumen teórico de hormigón del pilote (fuste cilíndrico + tronco de cono si lleva campana)
 * Útil para control de sobreconsumo en obra.
 */
export function calcularHormigonTeorico(pilote: Pick<
  Pilote,
  'diametro_proyecto_m' | 'profundidad_teorica_m' | 'tiene_campana' | 'diametro_campana_proyecto_m'
>): number {
  const rFuste = pilote.diametro_proyecto_m / 2;
  if (!pilote.tiene_campana || !pilote.diametro_campana_proyecto_m) {
    return Number((Math.PI * rFuste * rFuste * pilote.profundidad_teorica_m).toFixed(2));
  }

  const rCampana = pilote.diametro_campana_proyecto_m / 2;
  const alturaCampana = Math.min(1.1, Math.max(0.65, (rCampana - rFuste) * 2.2));
  const alturaFuste = Math.max(0.5, pilote.profundidad_teorica_m - alturaCampana);
  const volFuste = Math.PI * rFuste * rFuste * alturaFuste;
  const volCampana =
    ((Math.PI * alturaCampana) / 3) *
    (rFuste * rFuste + rFuste * rCampana + rCampana * rCampana);
  return Number((volFuste + volCampana).toFixed(2));
}

export function parseNumeroInput(raw: string): number | null {
  const limpio = raw.trim().replace(',', '.');
  if (!limpio) return null;
  const parsed = Number.parseFloat(limpio);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Number(parsed.toFixed(2));
}
