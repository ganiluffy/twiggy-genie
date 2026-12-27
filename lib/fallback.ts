import { APICallError, wrapLanguageModel } from "ai";

type Model = Extract<Parameters<typeof wrapLanguageModel>[0]["model"], { specificationVersion: "v4" }>;
type Stream = Awaited<ReturnType<Model["doStream"]>>["stream"];

const orAbort = <T>(p: PromiseLike<T>, signal: AbortSignal) =>
  new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    p.then(resolve, reject);
  });

// Waits for the first real part of the answer, then hands back the whole stream, that part included.
async function untilStarted(stream: Stream, signal: AbortSignal): Promise<Stream> {
  const reader = stream.getReader();
  const head: Awaited<ReturnType<typeof reader.read>>[] = [];
  for (;;) {
    const next = await orAbort(reader.read(), signal);
    if (next.value?.type === "error") throw next.value.error;
    head.push(next);
    if (next.done || !["stream-start", "response-metadata", "raw"].includes(next.value.type)) break;
  }
  return new ReadableStream({
    async pull(out) {
      const next = head.shift() ?? (await reader.read());
      if (next.done) out.close();
      else out.enqueue(next.value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

// Chains models: if one fails to start an answer (busy, out of quota) or stays silent for startMs, the next one is tried.
// Free tiers have per-model quotas, so a second model keeps Genie answering when the first is exhausted.
export function withFallbacks(models: Model[], startMs = 8_000): Model {
  return wrapLanguageModel({
    model: models[0],
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ params }) => {
        for (let i = 0; ; i++) {
          const last = i === models.length - 1;
          const silent = new AbortController();
          const timer = last ? undefined : setTimeout(() => silent.abort(new Error(`no answer in ${startMs} ms`)), startMs);
          const signal = AbortSignal.any([silent.signal, ...(params.abortSignal ? [params.abortSignal] : [])]);
          try {
            const res = await orAbort(models[i].doStream({ ...params, abortSignal: signal }), signal);
            return { ...res, stream: await untilStarted(res.stream, signal) };
          } catch (e) {
            if (last || params.abortSignal?.aborted || !(APICallError.isInstance(e) || silent.signal.aborted)) throw e;
            console.warn(`model fallback -> ${models[i + 1].modelId}: ${APICallError.isInstance(e) ? (e.statusCode ?? "") : ""} ${String((e as Error).message).slice(0, 80)}`);
          } finally {
            clearTimeout(timer);
          }
        }
      },
    },
  });
}
