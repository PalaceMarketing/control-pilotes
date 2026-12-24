const CORS_HEADERS = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function GET(): Response {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const modelo = (
    process.env.GEMINI_MODEL || 'gemini-3-flash-preview'
  ).trim();

  return Response.json(
    {
      configurado: Boolean(apiKey),
      modelo,
      modoApi: 'sync',
    },
    {
      headers: CORS_HEADERS,
    }
  );
}
