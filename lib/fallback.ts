import { APICallError, wrapLanguageModel } from "ai";

type Model = Extract<Parameters<typeof wrapLanguageModel>[0]["model"], { specificationVersion: "v4" }>;

// Chains models: if one fails to start a response (busy, out of quota, unavailable), the next one is tried.
// Free tiers have per-model quotas, so a second model keeps Genie answering when the first is exhausted.
export function withFallbacks(models: Model[]): Model {
  const [first, ...rest] = models;
  return rest.reduce<Model>(
    (primary, fallback) =>
      wrapLanguageModel({
        model: primary,
        middleware: {
          specificationVersion: "v4",
          wrapStream: async ({ doStream, params }) => {
            try {
              return await doStream();
            } catch (e) {
              if (!APICallError.isInstance(e)) throw e;
              console.warn(`model fallback -> ${fallback.modelId}: ${e.statusCode ?? ""} ${e.message.slice(0, 80)}`);
              return fallback.doStream(params);
            }
          },
        },
      }),
    first,
  );
}
