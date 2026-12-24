import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Obra, PiloteConRegistro } from '../types/database';
import {
  ESTADO_CONFIG,
  formatEtiquetaProfundidad,
  formatFechaHoraAR,
  resolverCampanaRealizada,
} from './formatters';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Genera y exporta el Parte Diario en formato CSV compatible con Excel (UTF-8 con BOM).
 * - En Android nativo (APK Capacitor): guarda en caché y abre el menú compartir de Android (WhatsApp, Drive, Mail, Archivos).
 * - En navegador web: descarga el archivo .csv directamente.
 */
export function exportarParteDiarioCsv(
  obra: Obra,
  pilotes: PiloteConRegistro[]
): string {
  const encabezados = [
    'Obra',
    'Pilote',
    'Estado',
    'Diámetro Pozo (cm)',
    'Campana Realizada',
    'Diámetro Campana (cm)',
    'Profundidad Teórica (m)',
    'Profundidad Final (m)',
    'Etiqueta Plano',
    'Hormigón (m³)',
    'Última Actualización',
    'Operario',
    'Observaciones',
  ];

  const filas = pilotes.map((p) => {
    const r = p.registro;
    const conCampanaReal = resolverCampanaRealizada(p, r);
    const diamCampM = conCampanaReal
      ? (p.diametro_campana_proyecto_m ??
          r.diametro_campana_real_m ??
          Number((p.diametro_proyecto_m * 2).toFixed(2)))
      : null;

    return [
      obra.nombre,
      p.codigo,
      ESTADO_CONFIG[r.estado].label,
      Math.round(p.diametro_proyecto_m * 100),
      conCampanaReal ? 'Sí (c/c)' : 'No (s/c)',
      diamCampM !== null ? Math.round(diamCampM * 100) : '',
      p.profundidad_teorica_m.toFixed(2),
      r.profundidad_real_m !== null ? r.profundidad_real_m.toFixed(2) : '',
      formatEtiquetaProfundidad(r.profundidad_real_m, conCampanaReal) ?? '',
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

  const contenidoConBom = '\uFEFF' + contenido;

  const hoy = new Date();
  const fechaSlug = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  const obraSlug = obra.nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const nombreArchivo = `parte-diario-${obraSlug}-${fechaSlug}.csv`;

  if (Capacitor.isNativePlatform()) {
    void (async () => {
      try {
        const res = await Filesystem.writeFile({
          path: nombreArchivo,
          data: contenidoConBom,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({
          title: `Parte Diario — ${obra.nombre}`,
          text: `Parte Diario de pilotes: ${obra.nombre}`,
          url: res.uri,
          dialogTitle: 'Compartir o guardar Parte Diario (CSV)',
        });
      } catch {
        // Si el usuario cancela el diálogo compartir, ignoramos sin error
      }
    })();
    return nombreArchivo;
  }

  const blob = new Blob([contenidoConBom], {
    type: 'text/csv;charset=utf-8;',
  });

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
