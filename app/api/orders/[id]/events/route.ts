import { AppError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";

export const maxDuration = 60;

// G3: Server-Sent Events. Pushes the order whenever its status changes; the browser's EventSource
// reconnects on its own if the stream ends (we close after ~50s to stay inside serverless limits).
export async function GET(req: Request, ctx: RouteContext<"/api/orders/[id]/events">) {
  const { id } = await ctx.params;
  let user;
  try {
    user = await requireUser(req);
    await trackOrder(user, id); // 404 before opening a stream if it isn't this user's order
  } catch (e) {
    const status = e instanceof AppError ? e.status : 500;
    return Response.json({ error: e instanceof Error ? e.message : "error" }, { status });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let last = "";
      const until = Date.now() + 50_000;
      while (!req.signal.aborted && Date.now() < until) {
        const order = await trackOrder(user, id);
        if (order.status !== last) {
          controller.enqueue(encoder.encode(`event: order\ndata: ${JSON.stringify(order)}\n\n`));
          last = order.status;
        }
        if (order.status === "DELIVERED" || order.status === "CANCELLED") break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
