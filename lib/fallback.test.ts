import { test } from "node:test";
import assert from "node:assert/strict";
import { APICallError, simulateReadableStream, streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { withFallbacks } from "./fallback.ts";

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };
const says = (text: string) => new MockLanguageModelV4({
  doStream: async () => ({
    stream: simulateReadableStream({
      chunks: [
        { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: text }, { type: "text-end", id: "t" },
        { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
      ],
    }),
  }),
});
const busy = () => new MockLanguageModelV4({
  doStream: async () => {
    throw new APICallError({ message: "quota exceeded", url: "x", requestBodyValues: {}, statusCode: 429, isRetryable: false });
  },
});

test("falls back to the next model when one is out of quota or busy", async () => {
  const result = streamText({ model: withFallbacks([busy(), busy(), says("from third")]), prompt: "hi", maxRetries: 0 });
  assert.equal(await result.text, "from third");
});

test("uses the first model when it works", async () => {
  const result = streamText({ model: withFallbacks([says("first"), says("second")]), prompt: "hi", maxRetries: 0 });
  assert.equal(await result.text, "first");
});
