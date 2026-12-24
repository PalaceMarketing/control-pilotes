import { put } from '@vercel/blob';

interface UploadBody {
  carpeta?: 'planos' | 'fotos';
  nombre?: string;
  mimeType?: string;
  dataBase64?: string;
}

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: NO_CACHE_HEADERS });
}

function sanitizarNombre(nombre: string, extFallback: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (!limpio) return `archivo.${extFallback}`;
  return limpio.includes('.') ? limpio : `${limpio}.${extFallback}`;
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json(
      {
        error: 'Almacenamiento de archivos no configurado (falta BLOB_READ_WRITE_TOKEN).',
      },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  let body: UploadBody;
  try {
    body = (await request.json()) as UploadBody;
  } catch {
    return Response.json(
      { error: 'Cuerpo JSON inválido.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const carpeta = body.carpeta === 'fotos' ? 'fotos' : 'planos';
  const mimeType =
    typeof body.mimeType === 'string' && body.mimeType.startsWith('image/')
      ? body.mimeType
      : 'image/webp';
  const rawBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';

  if (!rawBase64) {
    return Response.json(
      { error: 'Falta el contenido base64 de la imagen.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const ext =
    mimeType.includes('webp')
      ? 'webp'
      : mimeType.includes('png')
        ? 'png'
        : 'jpg';
  const safeName = sanitizarNombre(body.nombre || `imagen.${ext}`, ext);
  const buffer = Buffer.from(rawBase64, 'base64');

  if (buffer.byteLength > 4 * 1024 * 1024) {
    return Response.json(
      { error: 'La imagen supera el máximo de 4 MB permitido.' },
      { status: 413, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const pathname = `${carpeta}/${Date.now()}-${safeName}`;
    const blob = await put(pathname, buffer, {
      access: 'public',
      addRandomSuffix: true,
      contentType: mimeType,
    });
    return Response.json(
      { url: blob.url, pathname: blob.pathname },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo subir la imagen al servidor.',
      },
      { status: 502, headers: NO_CACHE_HEADERS }
    );
  }
}
