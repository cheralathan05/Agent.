export const revalidate = 0;

/**
 * GitHub star fetching is disabled in standalone local mode.
 */
export async function GET() {
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
