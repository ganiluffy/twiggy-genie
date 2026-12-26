import { metadataCorsOptionsRequestHandler, protectedResourceHandler } from "mcp-handler";

// RFC 9728: tells MCP clients that /mcp is protected and Twiggy itself is the authorization server.
// Served here and at /mcp below it, because clients look in either place.
export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return protectedResourceHandler({ authServerUrls: [origin], resourceUrl: `${origin}/mcp` })(req);
}
export const OPTIONS = metadataCorsOptionsRequestHandler();
