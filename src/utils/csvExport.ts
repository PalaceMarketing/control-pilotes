import type { Obra, PiloteConRegistro } from '../types/database';
import { ESTADO_CONFIG, formatFechaHoraAR } from './formatters';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Genera y descarga el Parte Diario en formato CSV compatible con Microsoft Excel (UTF-8 con BOM).
 */
export function exportarParteDiarioCsv(
  obra: Obra,
  pilotes: PiloteConRegistro[]
): string {
  const encabezados = [
    'Obra',
    'Pilote',
    'Estado',
    'Diámetro Proy. (m)',
    'Diámetro Real (m)',
    'Campana',
    'Campana Proy. (m)',
    'Campana Real (m)',
    'Profundidad Proy. (m)',
    'Profundidad Real (m)',
    'Hormigón (m³)',
    'Última Actualización',
    'Operario',
    'Observaciones',
  ];

  const filas = pilotes.map((p) => {
    const r = p.registro;
    return [
      obra.nombre,
      p.codigo,
      ESTADO_CONFIG[r.estado].label,
      p.diametro_proyecto_m.toFixed(2),
      r.diametro_fuste_real_m !== null ? r.diametro_fuste_real_m.toFixed(2) : '',
      p.tiene_campana ? 'Con campana' : 'Sin campana',
      p.tiene_campana && p.diametro_campana_proyecto_m !== null
        ? p.diametro_campana_proyecto_m.toFixed(2)
        : '',
      p.tiene_campana && r.diametro_campana_real_m !== null
        ? r.diametro_campana_real_m.toFixed(2)
        : '',
      p.profundidad_teorica_m.toFixed(2),
      r.profundidad_real_m !== null ? r.profundidad_real_m.toFixed(2) : '',
      r.hormigon_m3 !== null ? r.hormigon_m3.toFixed(2) : '',
      formatFechaHoraAR(r.actualizado_en),
      r.operario || '',
      r.observaciones || '',
    ];
  });

  const contenido = [
    encabezados.map(escapeCsvCell).join(','),
    ...filas.map((fila) => fila.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF' + contenido], {
    type: 'text/csv;charset=utf-8;',
  });

  const hoy = new Date();
  const fechaSlug = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  const obraSlug = obra.nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const nombreArchivo = `parte-diario-${obraSlug}-${fechaSlug}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', nombreArchivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return nombreArchivo;
}
