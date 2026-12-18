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
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
