/**
 * Esquema de tipos alineado 1:1 con las futuras tablas de Supabase:
 * - public.obras
 * - public.planos
 * - public.pilotes
 * - public.registros_obra
 */

export type EstadoPilote = 'pendiente' | 'en_proceso' | 'terminado' | 'observado';

export type ModoVista = 'obra' | 'oficina';

export type PlantillaSvgPlano = 'torre_sur' | 'nave_industrial';

export type RotacionPlano = 0 | 90 | 180 | 270;

export type OperarioNombre = 'Mateo' | 'Agustín' | 'Franco' | 'Maxi';

export interface Obra {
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

export interface NuevaObraInput {
  nombre: string;
  ubicacion: string;
  cliente: string;
  codigo_obra?: string;
  contratista?: string;
}

export interface Plano {
  id: string;
  obra_id: string;
  nombre: string;
  version: string;
  tipo_fuente: 'svg_demo' | 'imagen' | 'pdf_renderizado' | 'pdf_simulado';
  svg_template?: PlantillaSvgPlano;
  archivo_url?: string;
  archivo_nombre?: string;
  /** Relación ancho/alto real del plano para que pos_x y pos_y coincidan siempre sobre cada pozo */
  aspect_ratio: number;
  /** Rotación aplicada al visor (0, 90, 180, 270 grados horarios) */
  rotacion_grados?: RotacionPlano;
  actualizado_en: string;
}

export interface Pilote {
  id: string;
  obra_id: string;
  plano_id: string;
  codigo: string;
  eje_x: string;
  eje_y: string;
  /** Coordenada horizontal en porcentaje (0 - 100) relativa al plano */
  pos_x: number;
  /** Coordenada vertical en porcentaje (0 - 100) relativa al plano */
  pos_y: number;
  diametro_proyecto_m: number;
  tiene_campana: boolean;
  diametro_campana_proyecto_m: number | null;
  profundidad_teorica_m: number;
}

export interface RegistroObra {
  id: string;
  pilote_id: string;
  obra_id: string;
  estado: EstadoPilote;
  profundidad_real_m: number | null;
  diametro_fuste_real_m: number | null;
  /** Indica si efectivamente se ejecutó la campana en obra (c/c vs s/c) */
  campana_realizada?: boolean | null;
  diametro_campana_real_m: number | null;
  hormigon_m3: number | null;
  operario: string;
  observaciones: string;
  foto_url: string | null;
  foto_nombre: string | null;
  actualizado_en: string | null;
}

/** Vista combinada para la UI (equivalente a SELECT pilotes.*, registros_obra.*) */
export interface PiloteConRegistro extends Pilote {
  registro: RegistroObra;
}

export interface RegistroObraInput {
  estado: EstadoPilote;
  profundidad_real_m: number | null;
  diametro_fuste_real_m: number | null;
  campana_realizada: boolean;
  diametro_campana_real_m: number | null;
  hormigon_m3: number | null;
  operario: string;
  observaciones: string;
  foto_url: string | null;
  foto_nombre: string | null;
}

export interface NuevoPiloteInput {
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

export interface DatabaseSnapshot {
  obras: Obra[];
  planos: Plano[];
  pilotes: Pilote[];
  registros_obra: RegistroObra[];
  updated_at?: string;
}
