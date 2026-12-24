// Checks Genie's wiring without an LLM key: a scripted mock model calls our real MCP server
// through the AI SDK MCP client, and the yes-gate must block an unconfirmed place_order.
// Usage: npx tsx scripts/genie-plumbing.mts [baseUrl]   (server must be running)
import assert from "node:assert/strict";
import { simulateReadableStream, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { runGenie } from "../lib/genie.ts";
import type { User } from "../lib/auth.ts";

const BASE = process.argv[2] ?? "http://localhost:3000";
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };
const finish = (unified: "tool-calls" | "stop") => ({ type: "finish" as const, finishReason: { unified, raw: undefined }, logprobs: undefined, usage });

let step = 0;
const model = new MockLanguageModelV4({
  doStream: async () => {
    step++;
    const chunks: object[] = step === 1
      ? [
          { type: "tool-call" as const, toolCallId: "c1", toolName: "search_restaurants", input: JSON.stringify({ min_spice: 4, max_price: 300 }) },
          { type: "tool-call" as const, toolCallId: "c2", toolName: "place_order", input: JSON.stringify({ confirmation_id: "cnf_made_up" }) },
          finish("tool-calls"),
        ]
      : [{ type: "text-start" as const, id: "t" }, { type: "text-delta" as const, id: "t", delta: "done" }, { type: "text-end" as const, id: "t" }, finish("stop")];
    return { stream: simulateReadableStream({ chunks: chunks as never }) };
  },
});

const { token } = await (await fetch(`${BASE}/api/eval/token`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
})).json();
const user: User = { id: "x", email: "", phone: null, monthly_budget: null, name: "Test", address: "", city: "Bengaluru", lat: 12.97, lng: 77.59, diet: "veg", allergens: ["peanut"], budget: 500 };
const messages: UIMessage[] = [{ id: "u1", role: "user", parts: [{ type: "text", text: "spicy veg under 300, order it" }] }];

const result = await runGenie({ user, token, mcpUrl: `${BASE}/mcp`, messages, model });
await result.consumeStream();
const steps = await result.steps;
const outputs = steps.flatMap((s) => s.content).filter((c) => c.type === "tool-result" || c.type === "tool-error");
const search = outputs.find((o) => o.toolName === "search_restaurants");
const place = outputs.find((o) => o.toolName === "place_order");

assert.equal(search?.type, "tool-result", "search_restaurants should run over MCP");
const data = (search as { output: { structuredContent: { results: { dishes: { veg_type: string; allergens: string[] }[] }[] } } }).output.structuredContent;
assert.ok(data.results.length > 0, "search should return results");
console.log(`✓ MCP client -> /mcp works (${data.results.length} restaurants)`);
assert.equal(place?.type, "tool-error", "place_order must be blocked");
console.log(`✓ unconfirmed place_order blocked: ${String((place as { error: unknown }).error).slice(0, 90)}…`);
