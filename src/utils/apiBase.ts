/**
 * Base URL para llamadas a la API.
 * - En web (Vercel o dev local): '' (mismo origen).
 * - En la APK Android (Capacitor): apunta a la producción en Vercel (VITE_API_BASE_URL)
 *   para mantener sincronización en tiempo real entre el APK, navegadores y PC de oficina.
 */
const RAW_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim();

export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const normalizado = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizado}`;
}
