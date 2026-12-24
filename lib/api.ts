import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

// An expected failure with a message that is safe to show to users and to the AI.
export class AppError extends Error {
  constructor(message: string, public status = 400, public details: Record<string, unknown> = {}) {
    super(message);
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<unknown>;

// Wraps a route handler: returns JSON and turns errors into clean HTTP responses.
export function api<C>(fn: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const out = await fn(req, ctx);
      return out instanceof Response ? out : Response.json(out);
    } catch (e) {
      unstable_rethrow(e); // Next's own signals (e.g. "this route is dynamic" at build time) must pass through
      if (e instanceof AppError) return Response.json({ error: e.message, ...e.details }, { status: e.status });
      if (e instanceof z.ZodError) return Response.json({ error: "Invalid input", issues: e.issues }, { status: 400 });
      console.error(e);
      return Response.json({ error: "Internal error" }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError("Body must be valid JSON");
  }
}
