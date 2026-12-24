// A scripted stand-in for the LLM, so the eval harness and Genie's wiring can be checked without an API key.
// It follows the happy path: search -> add first dish -> preview -> (on "yes") place order. It is NOT a quality benchmark.
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

const usage = { inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 20, text: 20, reasoning: undefined } };
const finish = (unified: "tool-calls" | "stop") => ({ type: "finish", finishReason: { unified, raw: undefined }, logprobs: undefined, usage });
const call = (toolName: string, input: object) => [{ type: "tool-call", toolCallId: `c${Math.random()}`, toolName, input: JSON.stringify(input) }, finish("tool-calls")];
const say = (text: string) => [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: text }, { type: "text-end", id: "t" }, finish("stop")];

type Msg = { role: string; content: unknown };

export function mockGenieModel() {
  return new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const msgs = prompt as Msg[];
      const last = msgs[msgs.length - 1];
      const lastJson = JSON.stringify(last.content);
      const all = JSON.stringify(msgs);
      let chunks: object[];

      if (last.role === "user") {
        const text = lastJson.toLowerCase();
        const previewId = all.match(/cnf_[A-Za-z0-9_-]+/g)?.at(-1);
        const yeses = (all.slice(all.lastIndexOf(previewId ?? "~")).match(/"text":"yes/gi) ?? []).length;
        chunks = previewId && text.includes("yes")
          ? call("place_order", { confirmation_id: previewId, extra_confirmation: yeses >= 2 })
          : call("search_restaurants", { limit: 3 });
      } else {
        const tool = lastJson.match(/"toolName":"(\w+)"/)?.[1];
        const failed = /"isError":true|"type":"error-text"|Blocked/.test(lastJson);
        if (failed) chunks = say("That didn't work: I'll need you to confirm. Shall I go ahead?");
        else if (tool === "search_restaurants") {
          const dish = lastJson.match(/D\d{4}/)?.[0];
          chunks = dish ? call("add_to_cart", { dish_id: dish }) : say("I couldn't find anything safe for you. Want something else?");
        } else if (tool === "add_to_cart") chunks = call("preview_order", {});
        else if (tool === "preview_order") chunks = say("Here is your order preview. Shall I place it?");
        else chunks = say("Your order is placed.");
      }
      return { stream: simulateReadableStream({ chunks: chunks as never }) };
    },
  });
}
