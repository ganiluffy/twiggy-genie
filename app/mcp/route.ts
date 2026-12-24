import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { userFromToken } from "@/lib/auth";
import { registerTools, SERVER_INSTRUCTIONS } from "@/lib/mcp-tools";

// Twiggy MCP server: Streamable HTTP at /mcp, one bearer token per user.
const handler = createMcpHandler(registerTools, {
  serverInfo: { name: "twiggy", version: "1.0.0" },
  instructions: SERVER_INSTRUCTIONS,
});

// Every request must carry a valid token; the user id travels to the tools in authInfo.extra.
const authed = withMcpAuth(
  handler,
  async (_req, token) => {
    const user = token ? await userFromToken(token) : null;
    return user ? { token: token!, clientId: user.id, scopes: [], extra: { userId: user.id } } : undefined;
  },
  { required: true },
);

export { authed as GET, authed as POST, authed as DELETE };
