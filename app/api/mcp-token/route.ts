import { api } from "@/lib/api";
import { issueToken, requireUser } from "@/lib/auth";

// Logged-in user creates a personal token to connect Claude Desktop, Cursor or MCP Inspector.
export const POST = api(async (req) => {
  const user = await requireUser(req);
  return { token: await issueToken(user.id, "mcp") };
});
