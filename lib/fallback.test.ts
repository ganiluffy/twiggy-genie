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

// Google sometimes accepts a request and then says nothing: seen live as a blank reply after 55 seconds.
const silent = () => new MockLanguageModelV4({ doStream: () => new Promise(() => {}) });
const silentStream = () => new MockLanguageModelV4({
  doStream: async () => ({ stream: new ReadableStream({ start: (c) => c.enqueue({ type: "stream-start", warnings: [] }) }) }),
});

test("moves on when a model stays silent, before or after opening the stream", async () => {
  const result = streamText({ model: withFallbacks([silent(), silentStream(), says("from third")], 30), prompt: "hi", maxRetries: 0 });
  assert.equal(await result.text, "from third");
});

test("a user who leaves stops the chain", async () => {
  const third = says("from second");
  const stop = new AbortController();
  const result = streamText({ model: withFallbacks([silent(), third], 5_000), prompt: "hi", maxRetries: 0, abortSignal: stop.signal, onError: () => {} });
  setTimeout(() => stop.abort(), 20);
  await result.consumeStream();
  assert.equal(third.doStreamCalls.length, 0);
});
