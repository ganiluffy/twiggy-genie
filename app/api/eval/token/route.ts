import { randomUUID } from "node:crypto";
import { api, body } from "@/lib/api";
import { createUser, issueToken } from "@/lib/auth";
import { EvalTokenInput } from "@/lib/schemas";

// Required contract for the automated tests: fresh user with this profile -> MCP bearer token.
export const POST = api(async (req) => {
  const profile = EvalTokenInput.parse(await body(req));
  const user = await createUser({ ...profile, email: `eval-${randomUUID()}@twiggy.test`, passwordHash: null, name: "Eval user" });
  return { token: await issueToken(user.id, "mcp") };
});
