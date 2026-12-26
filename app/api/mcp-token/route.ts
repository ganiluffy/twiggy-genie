import { api } from "@/lib/api";
import { issueToken, requireUser, revokeMcpTokens } from "@/lib/auth";

// Logged-in user creates a personal token to connect Claude Desktop, Cursor or MCP Inspector.
export const POST = api(async (req) => {
  const user = await requireUser(req);
  return { token: await issueToken(user.id, "mcp") };
});

export const DELETE = api(async (req) => ({ revoked: await revokeMcpTokens((await requireUser(req)).id) }));
