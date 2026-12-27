// Map pictures for the order card inside Claude and other MCP apps. Those apps run it in a sandbox that may send no
// Referer, and OpenStreetMap refuses such requests, so our server asks for them. Vercel's CDN keeps each one for a week,
// as the OSM tile policy wants. Only India, so this isn't an open proxy for the whole map.
export async function GET(req: Request, ctx: RouteContext<"/api/tiles/[z]/[x]/[y]">) {
  const { z, x, y } = await ctx.params;
  if (![z, x, y].every((n) => /^\d{1,6}$/.test(n))) return new Response("Bad tile", { status: 400 });
  const n = 2 ** Number(z), lng = (Number(x) / n) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * Number(y)) / n))) * 180) / Math.PI;
  if (Number(z) < 5 || Number(z) > 18 || lng < 56 || lng > 98 || lat < 5 || lat > 41) return new Response("Outside the map", { status: 404 });
  const tile = await fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, {
    headers: { "user-agent": "food-delivery-map/1.0", referer: `${new URL(req.url).origin}/` }, signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!tile?.ok) return new Response("Map picture not available", { status: 502 });
  return new Response(tile.body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400, s-maxage=604800", "access-control-allow-origin": "*" } });
}
