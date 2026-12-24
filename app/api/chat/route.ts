import { createUIMessageStreamResponse, toUIMessageStream, type UIMessage } from "ai";
import { tokenFromRequest, userFromToken } from "@/lib/auth";
import { preparePhotos, runGenie } from "@/lib/genie";

export const maxDuration = 60;

export async function POST(req: Request) {
  const token = tokenFromRequest(req);
  const user = token ? await userFromToken(token) : null;
  if (!token || !user) return Response.json({ error: "Not logged in" }, { status: 401 });
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json({ error: "GOOGLE_GENERATIVE_AI_API_KEY is not set on the server" }, { status: 500 });
  }

  const { messages } = (await req.json()) as { messages: UIMessage[] };
  const photoError = preparePhotos(messages);
  if (photoError) return Response.json({ error: photoError }, { status: 400 });
  const mcpUrl = process.env.MCP_URL ?? new URL("/mcp", req.url).toString();
  const result = await runGenie({ user, token, mcpUrl, messages });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (e) => {
        const msg = e instanceof Error ? e.message : String(e);
        if (/quota|rate.?limit|429/i.test(msg)) return "Genie's AI key is out of quota right now. Please try again later (free-tier limits reset daily).";
        if (/high demand|overloaded|503|timeout|aborted/i.test(msg)) return "The AI model is busy right now. Please send your message again in a minute.";
        return msg;
      },
    }),
  });
}
