import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { checkAuthRequest, createCode, OAuthError, redirectWith, type AuthRequest } from "@/lib/oauth";

// Used by the /oauth/authorize consent page. Problems with the request itself come back as 400 and are shown
// on the page; only after the client and redirect_uri check out does the user's answer go back to the client.
async function checked(p: Partial<AuthRequest>) {
  try {
    return await checkAuthRequest(p);
  } catch (e) {
    if (e instanceof OAuthError) return { error: e.message };
    throw e;
  }
}

// GET: who is asking (for the consent screen).
export const GET = api(async (req) => {
  const r = await checked(Object.fromEntries(new URL(req.url).searchParams));
  if ("error" in r) return Response.json(r, { status: 400 });
  return { client_name: r.client.client_name, redirect_host: new URL(r.req.redirect_uri).host };
});

// POST: the logged-in user's answer. Returns where to send the browser.
export const POST = api(async (req) => {
  const user = await requireUser(req);
  const { approve, ...params } = (await body(req)) as Partial<AuthRequest> & { approve?: boolean };
  const r = await checked(params);
  if ("error" in r) return Response.json(r, { status: 400 });
  const redirect = approve
    ? redirectWith(r.req, { code: await createCode(user.id, r.req) })
    : redirectWith(r.req, { error: "access_denied" });
  return { redirect };
});
